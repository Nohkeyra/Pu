import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Edit2, Eye, EyeOff, Info, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { ToastMessage } from '../ui/Toast';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AdminMenuItemRow } from './AdminMenuItemRow';
import { MenuPictureField } from './MenuPictureField';
import { readUploadedPicture, uploadedPicturePath } from '@/lib/uploadedPicture';
import { invalidateFetchCache } from '@/lib/api';
import { showConfirm } from '@/lib/nativeService';

export interface MenuItem {
  id: string;
  nameEn: string;
  nameBm: string;
  descEn?: string;
  descBm?: string;
  price: number;
  category: 'breakfast' | 'lunch' | 'hi tea' | 'drinks';
  available?: boolean;
  image?: string;
}

interface AdminMenuTabProps {
  language: 'en' | 'bm';
  authHeaders: () => HeadersInit;
  getApiUrl: (endpoint: string) => string;
  toast: (options: Omit<ToastMessage, 'id'>) => void;
  onRegisterRefresh?: (fn: () => Promise<void>) => () => void;
}

export default function AdminMenuTab({
  language,
  authHeaders,
  getApiUrl,
  toast,
  onRegisterRefresh
}: AdminMenuTabProps) {
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'breakfast' | 'lunch' | 'hi tea' | 'drinks'>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'visible' | 'hidden'>('all');
  const [longPressedItem, setLongPressedItem] = useState<MenuItem | null>(null);
  
  // Form modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [formState, setFormState] = useState<Omit<MenuItem, 'id'>>({
    nameEn: '',
    nameBm: '',
    descEn: '',
    descBm: '',
    price: 0,
    category: 'lunch',
    available: true
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isPictureBusy, setIsPictureBusy] = useState(false);
  const [isRepairingImages, setIsRepairingImages] = useState(false);
  const pendingToggles = useRef(new Set<string>());

  const tText = (en: string, bm: string) => (language === 'bm' ? bm : en);

  const handleRepairImages = async () => {
    setIsRepairingImages(true);
    try {
      const response = await fetch(getApiUrl('/api/admin/menu/repair-images'), {
        method: 'POST',
        headers: authHeaders()
      });
      const data = await response.json();
      if (data.success) {
        toast({
          title: tText('Image health check complete', 'Pemeriksaan imej selesai'),
          description: data.message || tText('Menu images checked and repaired.', 'Semua imej menu telah diperiksa dan dibaik pulih.'),
          variant: 'success'
        });
        invalidateFetchCache('/api/menu');
        fetchMenuItems();
      } else {
        throw new Error(data.error || 'Failed to repair images');
      }
    } catch (err) {
      toast({
        title: tText('Repair failed', 'Gagal membaiki imej'),
        description: String(err),
        variant: 'error'
      });
    } finally {
      setIsRepairingImages(false);
    }
  };

  const fetchMenuItems = async () => {
    setLoading(true);
    try {
      const response = await fetch(getApiUrl('/api/menu'));
      if (!response.ok) throw new Error('Failed to fetch menu items');
      const data = await response.json();
      const rawList: MenuItem[] = data.menuItems || data.items || [];
      const listWithDefaults = rawList.map(item => ({
        ...item,
        available: item.available !== undefined ? Boolean(item.available) : true
      }));
      setMenuItems(listWithDefaults);
    } catch (err) {
      console.error(err);
      toast({
        title: tText('Failed to load menu', 'Gagal memuatkan menu'),
        description: String(err),
        variant: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMenuItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchMenuItemsRef = useRef(fetchMenuItems);
  useEffect(() => {
    fetchMenuItemsRef.current = fetchMenuItems;
  });

  useEffect(() => {
    if (!onRegisterRefresh) return;
    return onRegisterRefresh(async () => {
      invalidateFetchCache('/api/menu');
      await fetchMenuItemsRef.current();
    });
  }, [onRegisterRefresh]);

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setFormState({
      nameEn: '',
      nameBm: '',
      descEn: '',
      descBm: '',
      price: 0,
      category: selectedCategory !== 'all' ? selectedCategory : 'lunch',
      available: true,
      image: ''
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setFormState({
      nameEn: item.nameEn,
      nameBm: item.nameBm,
      descEn: item.descEn || '',
      descBm: item.descBm || '',
      price: item.price,
      category: item.category,
      available: item.available !== false,
      image: item.image || ''
    });
    setIsModalOpen(true);
  };

  const handleToggleAvailable = async (item: MenuItem) => {
    // Guard against overlapping writes for the same menu item.
    if (pendingToggles.current.has(item.id)) return;
    pendingToggles.current.add(item.id);
    const newStatus = item.available === false ? true : false;
    
    // Optimistic update
    setMenuItems(prev => prev.map(i => i.id === item.id ? { ...i, available: newStatus } : i));

    try {
      const response = await fetch(getApiUrl(`/api/admin/menu/${encodeURIComponent(item.id)}/toggle`), {
        method: 'PATCH',
        headers: {
          ...authHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ available: newStatus })
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `HTTP ${response.status}`);
      }
      const result = await response.json().catch(() => ({}));
      if (result.success === false) throw new Error(result.error || 'Menu update rejected');

      toast({
        title: newStatus 
          ? tText('Menu item visible', 'Menu ditayangkan') 
          : tText('Menu item hidden', 'Menu disembunyikan'),
        description: newStatus 
          ? tText(`"${tText(item.nameEn, item.nameBm)}" is now shown in the order form.`, `"${tText(item.nameEn, item.nameBm)}" kini dipaparkan dalam borang tempahan.`)
          : tText(`"${tText(item.nameEn, item.nameBm)}" is hidden from the order form.`, `"${tText(item.nameEn, item.nameBm)}" telah disembunyikan daripada borang tempahan.`),
        variant: 'success'
      });

      invalidateFetchCache('/api/menu');
    } catch (err) {
      console.error(err);
      // Revert optimistic update
      setMenuItems(prev => prev.map(i => i.id === item.id ? { ...i, available: item.available !== false } : i));
      toast({
        title: tText('Toggle failed', 'Gagal menukar status'),
        description: String(err),
        variant: 'error'
      });
    } finally {
      pendingToggles.current.delete(item.id);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.nameEn.trim() || !formState.nameBm.trim() || !Number.isFinite(formState.price) || formState.price <= 0 || formState.price > 9999) {
      toast({
        title: tText('Validation error', 'Ralat pengesahan'),
        description: tText('Please fill in both name fields and set a valid price.', 'Sila isi kedua-dua medan nama dan tetapkan harga yang sah.'),
        variant: 'warning'
      });
      return;
    }

    setIsSaving(true);
    try {
      const url = editingItem 
        ? getApiUrl(`/api/admin/menu/${encodeURIComponent(editingItem.id)}`)
        : getApiUrl('/api/admin/menu');
      
      const method = editingItem ? 'PUT' : 'POST';
      
      const picture = readUploadedPicture(formState.image);
      const payload = {
        ...formState,
        image: picture && uploadedPicturePath({ ...picture, pours: formState.category === 'drinks' }),
        id: editingItem ? editingItem.id : undefined
      };

      const response = await fetch(url, {
        method,
        headers: {
          ...authHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save menu item');
      }

      toast({
        title: editingItem 
          ? tText('Menu item updated', 'Menu berjaya dikemas kini') 
          : tText('Menu item added', 'Menu berjaya ditambah'),
        description: editingItem 
          ? tText('The menu item has been successfully updated.', 'Sajian menu telah berjaya dikemas kini.')
          : tText('The menu item has been successfully added to the system.', 'Sajian menu baru telah berjaya disimpan ke dalam sistem.'),
        variant: 'success'
      });

      invalidateFetchCache('/api/menu');
      setIsModalOpen(false);
      fetchMenuItems();
    } catch (err) {
      console.error(err);
      toast({
        title: tText('Failed to save item', 'Gagal menyimpan menu'),
        description: String(err),
        variant: 'error'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteItem = async (id: string, name: string) => {
    const isConfirmed = await showConfirm({
      title: tText('Confirm deletion', 'Sahkan pemadaman'),
      message: tText(`Are you sure you want to delete ${name}?`, `Adakah anda pasti mahu memadam hidangan ${name}?`),
      okButtonTitle: tText('Delete', 'Padam'),
      cancelButtonTitle: tText('Cancel', 'Batal')
    });
    if (!isConfirmed) {
      return;
    }

    try {
      const response = await fetch(getApiUrl(`/api/admin/menu/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: authHeaders()
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to delete item');
      }

      toast({
        title: tText('Item deleted', 'Hidangan dipadam'),
        description: tText('The item has been deleted successfully.', 'Hidangan telah berjaya dipadam.'),
        variant: 'success'
      });

      invalidateFetchCache('/api/menu');
      fetchMenuItems();
    } catch (err) {
      console.error(err);
      toast({
        title: tText('Delete failed', 'Gagal memadam'),
        description: String(err),
        variant: 'error'
      });
    }
  };

  // Counts & Stats
  const totalCount = menuItems.length;
  const visibleCount = useMemo(() => menuItems.filter(i => i.available !== false).length, [menuItems]);
  const hiddenCount = totalCount - visibleCount;

  // Filtered list
  const filteredMenuItems = useMemo(() => {
    return menuItems.filter(item => {
      const matchesSearch = 
        item.nameEn.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.nameBm.toLowerCase().includes(searchTerm.toLowerCase());
      
      const normalizedCat = item.category === 'hi tea' || (item.category as string) === 'hi-tea' ? 'hi tea' : item.category;
      const matchesCategory = selectedCategory === 'all' || normalizedCat === selectedCategory;

      const isVisible = item.available !== false;
      const matchesVisibility = 
        visibilityFilter === 'all' ||
        (visibilityFilter === 'visible' && isVisible) ||
        (visibilityFilter === 'hidden' && !isVisible);
      
      return matchesSearch && matchesCategory && matchesVisibility;
    });
  }, [menuItems, searchTerm, selectedCategory, visibilityFilter]);

  const categories = [
    { key: 'breakfast', label: tText('Breakfast', 'Sarapan') },
    { key: 'lunch', label: tText('Lunch', 'Tengah hari') },
    { key: 'hi tea', label: 'Hi-Tea' },
    { key: 'drinks', label: tText('Drinks', 'Minuman') },
  ] as const;
  const categoryName = (value: string) =>
    categories.find(({ key }) => key === (value === 'hi-tea' ? 'hi tea' : value))?.label ?? tText('Drinks', 'Minuman');
  const nameOf = (item: MenuItem) =>
    language === 'bm' ? (item.nameBm || item.nameEn) : (item.nameEn || item.nameBm);

  return (
    <div>
      <div className="admin-search-row">
        <div className="admin-search-input">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label={tText('Search the menu', 'Cari hidangan')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={tText('Search the menu…', 'Cari hidangan…')}
          />
        </div>
        <Button size="compact" onClick={handleOpenAddModal}>
          <Plus className="size-4" aria-hidden="true" />
          {tText('Add', 'Tambah')}
        </Button>
      </div>

      <div className="admin-chips" role="group" aria-label={tText('Meal category', 'Kategori hidangan')}>
        {[{ key: 'all' as const, label: tText('All', 'Semua') }, ...categories].map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={selectedCategory === key} onClick={() => setSelectedCategory(key)}>
            {label}
          </button>
        ))}
      </div>

      <div className="admin-results-strip mb-1">
        <p role="status">{filteredMenuItems.length} {tText('items', 'hidangan')}</p>
        <select
          className="admin-list-select ml-auto"
          aria-label={tText('Shown to customers', 'Paparan kepada pelanggan')}
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value as typeof visibilityFilter)}
        >
          <option value="all">{tText('Shown and hidden', 'Dipapar dan disorok')}</option>
          <option value="visible">{tText('Shown', 'Dipapar')} ({visibleCount})</option>
          <option value="hidden">{tText('Hidden', 'Disorok')} ({hiddenCount})</option>
        </select>
      </div>

      {loading ? (
        <div className="admin-loading" role="status">
          <RefreshCw className="size-5 animate-spin text-[var(--ui-action-text)] motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-sm text-[color:var(--ui-muted)]">{tText('Loading the menu…', 'Memuatkan menu…')}</p>
        </div>
      ) : filteredMenuItems.length === 0 ? (
        <div className="admin-overview-panel px-4 py-10 text-center">
          <Info className="mx-auto mb-2 size-6 text-[color:var(--ui-muted)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">{tText('Nothing found', 'Tiada hidangan ditemui')}</h2>
          <p className="mt-1 text-sm text-[color:var(--ui-muted)]">
            {tText('Clear the search or choose another category.', 'Kosongkan carian atau pilih kategori lain.')}
          </p>
        </div>
      ) : (
        <div className="admin-rows">
          {filteredMenuItems.map((item) => {
            const isVisible = item.available !== false;
            const displayName = nameOf(item);
            return (
              <AdminMenuItemRow
                key={item.id}
                item={item}
                displayName={displayName}
                categoryName={categoryName(item.category)}
                isVisible={isVisible}
                switchLabel={tText(`Show ${displayName} to customers`, `Papar ${displayName} kepada pelanggan`)}
                onToggle={handleToggleAvailable}
                onEdit={handleOpenEditModal}
                onLongPress={setLongPressedItem}
              />
            );
          })}
        </div>
      )}

      <button type="button" className="admin-text-button mt-2" onClick={handleRepairImages} disabled={isRepairingImages}>
        <RefreshCw size={16} className={isRepairingImages ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />
        {tText('Check and repair menu pictures', 'Semak dan baiki gambar menu')}
      </button>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? tText('Edit item', 'Kemas kini hidangan') : tText('Add an item', 'Tambah hidangan')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {tText('Name, price and category of the item', 'Nama, harga dan kategori hidangan')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveItem} className="grid gap-4">
            <label className="admin-field">
              {tText('Name in Malay', 'Nama dalam Bahasa Melayu')}
              <Input
                name="menu-name-bm"
                autoComplete="off"
                required
                value={formState.nameBm}
                onChange={(e) => setFormState(prev => ({ ...prev, nameBm: e.target.value }))}
                placeholder={tText('Example: Asam Pedas…', 'Contoh: Asam Pedas…')}
              />
            </label>
            <label className="admin-field">
              {tText('Name in English', 'Nama dalam Bahasa Inggeris')}
              <Input
                name="menu-name-en"
                autoComplete="off"
                required
                value={formState.nameEn}
                onChange={(e) => setFormState(prev => ({ ...prev, nameEn: e.target.value }))}
                placeholder={tText('Example: Asam Pedas…', 'Contoh: Asam Pedas…')}
              />
            </label>
            <label className="admin-field">
              {tText('Unit price (RM)', 'Harga seunit (RM)')}
              <Input
                name="menu-price"
                autoComplete="off"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.1"
                required
                value={formState.price || ''}
                onChange={(e) => setFormState(prev => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
                placeholder="12.00"
                className="tabular-nums"
              />
            </label>
            <div className="admin-field" role="group" aria-labelledby="menu-category-label">
              <span id="menu-category-label">{tText('Category', 'Kategori')}</span>
              <div className="admin-choice">
                {categories.map(({ key, label }) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={formState.category === key}
                    onClick={() => setFormState(prev => ({ ...prev, category: key }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <MenuPictureField
              language={language}
              image={formState.image || ''}
              isDrink={formState.category === 'drinks'}
              authHeaders={authHeaders}
              getApiUrl={getApiUrl}
              onChange={(image) => setFormState(prev => ({ ...prev, image }))}
              onBusy={setIsPictureBusy}
            />
            <label htmlFor="menu-available" className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-semibold">
              {tText('Show to customers', 'Papar kepada pelanggan')}
              <Switch
                id="menu-available"
                size="lg"
                checked={formState.available}
                onCheckedChange={(checked) => setFormState(prev => ({ ...prev, available: checked }))}
              />
            </label>

            <DialogFooter className="items-stretch sm:items-center">
              {editingItem && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-[var(--ui-delete-text)] dark:text-[var(--ui-delete-text)] sm:mr-auto"
                  onClick={() => {
                    setIsModalOpen(false);
                    void handleDeleteItem(editingItem.id, nameOf(editingItem));
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {tText('Delete', 'Padam')}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                {tText('Cancel', 'Batal')}
              </Button>
              <Button type="submit" isLoading={isSaving} disabled={isPictureBusy}>{tText('Save', 'Simpan')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!longPressedItem} onOpenChange={(open) => !open && setLongPressedItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{longPressedItem ? nameOf(longPressedItem) : ''}</DialogTitle>
            <DialogDescription>RM {longPressedItem?.price.toFixed(2)}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Button
              variant="outline"
              className="justify-start"
              onClick={() => {
                if (!longPressedItem) return;
                handleToggleAvailable(longPressedItem);
                setLongPressedItem(null);
              }}
            >
              {longPressedItem?.available !== false
                ? <EyeOff className="size-4" aria-hidden="true" />
                : <Eye className="size-4" aria-hidden="true" />}
              {longPressedItem?.available !== false
                ? tText('Hide from customers', 'Sorok daripada pelanggan')
                : tText('Show to customers', 'Papar kepada pelanggan')}
            </Button>
            <Button
              variant="outline"
              className="justify-start"
              onClick={() => {
                if (!longPressedItem) return;
                handleOpenEditModal(longPressedItem);
                setLongPressedItem(null);
              }}
            >
              <Edit2 className="size-4" aria-hidden="true" />
              {tText('Edit item', 'Kemas kini hidangan')}
            </Button>
            <Button
              variant="ghost"
              className="mt-2 justify-start text-[var(--ui-delete-text)] dark:text-[var(--ui-delete-text)]"
              onClick={() => {
                if (!longPressedItem) return;
                handleDeleteItem(longPressedItem.id, nameOf(longPressedItem));
                setLongPressedItem(null);
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {tText('Delete item', 'Padam hidangan')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
