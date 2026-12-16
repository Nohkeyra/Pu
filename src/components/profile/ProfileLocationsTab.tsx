import React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LOCATION_DETAILS_MAX_LENGTH } from '@/lib/locationDetails';
import { Textarea } from '@/components/ui/textarea';
import { MapPin, Plus, Trash2, Edit3, CheckCircle2, Building } from 'lucide-react';
import type { SavedLocation } from '@/types';

interface ProfileLocationsTabProps {
  savedLocations: SavedLocation[];
  isAddingLocation: boolean;
  setIsAddingLocation: (val: boolean) => void;
  newLocationLabel: string;
  setNewLocationLabel: (val: string) => void;
  newLocationAddress: string;
  setNewLocationAddress: (val: string) => void;
  newLocationDetails: string;
  setNewLocationDetails: (val: string) => void;
  editingLocationId: string | null;
  setEditingLocationId: (val: string | null) => void;
  handleSaveLocation?: () => void;
  handleAddLocation?: (e?: React.FormEvent) => void | Promise<void>;
  handleEditLocationClick?: (loc: SavedLocation) => void;
  handleDeleteLocation: (id: string) => void;
  handleSetDefaultLocation?: (id: string) => void;
  t: (en: string, bm: string) => string;
  tGlobal?: (key: string | number) => string;
}

export function ProfileLocationsTab({
  savedLocations,
  isAddingLocation,
  setIsAddingLocation,
  newLocationLabel,
  setNewLocationLabel,
  newLocationAddress,
  setNewLocationAddress,
  newLocationDetails,
  setNewLocationDetails,
  editingLocationId,
  setEditingLocationId,
  handleSaveLocation,
  handleAddLocation,
  handleDeleteLocation,
  handleSetDefaultLocation,
  t,
}: ProfileLocationsTabProps) {
  return (
    <Card className="profile-section bg-card dark:bg-card/40 border border-secondary/80 dark:border-foreground/10 p-5 sm:p-6 shadow-sm space-y-5">
      <CardHeader className="profile-section-header batik-header flex flex-row items-center justify-between pb-4 border-b border-secondary/80 dark:border-foreground/10 p-0 space-y-0">
        <div>
          <CardTitle className="text-base sm:text-lg font-bold text-deep-forest dark:text-foreground">
            {t('Saved Delivery Locations', 'Lokasi Penghantaran Tersimpan')}
          </CardTitle>
          <CardDescription className="microcopy-12 font-normal mt-0.5">
            {t('Save frequently used office halls or event addresses for 1-click catering checkout.', 'Simpan alamat pejabat/dewan untuk tempahan pantas.')}
          </CardDescription>
        </div>
        {!isAddingLocation && (
          <Button
            onClick={() => {
              setIsAddingLocation(true);
              setEditingLocationId(null);
              setNewLocationLabel('');
              setNewLocationAddress('');
              setNewLocationDetails('');
            }}
            size="sm"
            className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('Add Location', 'Tambah Lokasi')}</span>
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-5 p-0 pt-0">
        {/* Form: Add or Edit location */}
        {isAddingLocation && (
          <Card variant="outlined" className="bg-card dark:bg-background/40 p-4 rounded-xl border border-secondary space-y-4 shadow-none">
            <h4 className="text-xs font-bold uppercase tracking-wider text-deep-forest dark:text-foreground">
              {editingLocationId ? t('Edit Saved Location', 'Kemaskini Lokasi') : t('Add New Delivery Location', 'Tambah Lokasi Baru')}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-sans">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-muted-foreground">{t('Location Label / Name', 'Label Lokasi *')}</Label>
                <Input
                  value={newLocationLabel}
                  onChange={(e) => setNewLocationLabel(e.target.value)}
                  placeholder={t('e.g. Main HQ Boardroom, Bilik Mesyuarat Utama', 'Cth: Bilik Mesyuarat Utama')}
                  className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-bold text-muted-foreground">{t('Full Address', 'Alamat Penuh *')}</Label>
                <Textarea
                  value={newLocationAddress}
                  onChange={(e) => setNewLocationAddress(e.target.value)}
                  rows={2}
                  placeholder={t('Enter building name, floor, street & postcode', 'Masukkan nama bangunan, tingkat, jalan & poskod')}
                  className="rounded-lg bg-card border-secondary text-sm font-semibold resize-none focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="saved-location-details" className="text-xs font-bold text-muted-foreground">
                  {t('Location details (optional)', 'Butiran Lokasi (pilihan)')}
                </Label>
                <Input
                  id="saved-location-details"
                  value={newLocationDetails}
                  maxLength={LOCATION_DETAILS_MAX_LENGTH}
                  onChange={(e) => setNewLocationDetails(e.target.value)}
                  placeholder={t('e.g. Block C, Level 5, Cempaka Meeting Room', 'Contoh: Blok C, Aras 5, Bilik Mesyuarat Cempaka')}
                  className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                onClick={() => {
                  setIsAddingLocation(false);
                  setEditingLocationId(null);
                }}
                variant="ghost"
                size="sm"
                className="rounded-lg text-stone hover:bg-secondary font-bold text-xs"
              >
                {t('Cancel', 'Batal')}
              </Button>
              <Button
                onClick={handleAddLocation || handleSaveLocation}
                size="sm"
                className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs"
              >
                {t('Save Location', 'Simpan Lokasi')}
              </Button>
            </div>
          </Card>
        )}

        {/* List of saved locations */}
        {savedLocations.length === 0 ? (
          <div className="text-center py-12 bg-card/50 dark:bg-background/10 rounded-xl border border-dashed border-secondary">
            <MapPin className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
            <p className="text-xs font-bold text-deep-forest dark:text-muted-foreground">
              {t('No Saved Locations Yet', 'Tiada Lokasi Tersimpan')}
            </p>
            <p className="microcopy-12 text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
              {t('Add your office address to quickly select it when creating future catering orders.', 'Tambah alamat pejabat anda untuk kemudahan tempahan katering akan datang.')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savedLocations.map((loc) => (
              <Card
                key={loc.id}
                className={`profile-location-card p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                  loc.isDefault
                    ? 'bg-card/50 dark:bg-background/30 border-secondary shadow-sm'
                    : 'bg-card border-secondary/80 dark:border-foreground/10 hover:border-secondary'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span className="text-xs font-bold text-deep-forest dark:text-foreground leading-none">{loc.label}</span>
                    </div>
                    {loc.isDefault && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-card dark:bg-secondary text-muted-foreground border border-secondary/50 dark:border-secondary">
                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500" />
                        {t('Default', 'Utama')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-normal leading-relaxed pl-5">
                    {loc.address}
                  </p>
                  {loc.details && (
                    <p className="text-xs text-muted-foreground font-semibold leading-relaxed pl-5">
                      {loc.details}
                    </p>
                  )}
                </div>

                <div className="profile-location-actions flex items-center justify-between pt-2 border-t border-card dark:border-foreground/5 text-xs">
                  {!loc.isDefault && handleSetDefaultLocation ? (
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => handleSetDefaultLocation && handleSetDefaultLocation(loc.id)}
                      className="h-auto p-0 text-muted-foreground hover:text-deep-forest dark:hover:text-foreground font-bold text-xs"
                    >
                      {t('Set as Default', 'Jadikan Utama')}
                    </Button>
                  ) : (
                    <span className="text-border dark:text-muted-foreground text-xs font-semibold">{loc.isDefault ? t('Primary Address', 'Alamat Utama') : ''}</span>
                  )}

                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      onClick={() => {
                        setEditingLocationId(loc.id);
                        setNewLocationLabel(loc.label);
                        setNewLocationAddress(loc.address);
                        setNewLocationDetails(loc.details ?? '');
                        setIsAddingLocation(true);
                      }}
                      className="h-7 w-7 text-muted-foreground hover:text-deep-forest dark:hover:text-foreground rounded transition-colors"
                      title={t('Edit', 'Kemaskini')}
                      aria-label={t(`Edit location ${loc.label}`, `Kemaskini lokasi ${loc.label}`)}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      onClick={() => handleDeleteLocation(loc.id)}
                      className="h-7 w-7 text-rose-400 hover:text-rose-600 rounded transition-colors"
                      title={t('Delete', 'Padam')}
                      aria-label={t(`Delete location ${loc.label}`, `Padam lokasi ${loc.label}`)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
