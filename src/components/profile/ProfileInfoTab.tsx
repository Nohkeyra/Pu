import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BILLING_ADDRESS_MAX_LENGTH } from '@/lib/profileBillingAddress';
import { FINANCE_EMAIL_MAX_LENGTH, isInvalidFinanceEmail } from '@/lib/invoiceRecipients';
import { useLanguage } from '@/context/LanguageContext';
import { FormError } from '@/components/ui/FormError';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { User as UserIcon, Mail, Phone, Building, Briefcase, Edit3, Check, Loader2, MapPin } from 'lucide-react';
import type { UserProfile } from '@/types';
import { SAVED_COMPANIES } from '@/constants/companies';
import { PetronasCompanyFieldNotice } from '@/components/order/PetronasCompanyFieldNotice';
import {
  PETRONAS_COMPANIES,
  applyCanonicalCompanyName,
  getVerifiedOrderCompanyCode,
  resolveVerifiedPetronasCode,
} from '@/lib/petronasAutofill';

interface ProfileInfoTabProps {
  profile: UserProfile | null;
  isLoadingProfile?: boolean;
  editName: string;
  setEditName: (val: string) => void;
  editContact: string;
  setEditContact: (val: string) => void;
  editTo: string;
  setEditTo: (val: string) => void;
  selectedCompany: string;
  setSelectedCompany: (val: string) => void;
  editCompanyCode?: string;
  setEditCompanyCode?: (val: string) => void;
  language?: string;
  editAttn: string;
  setEditAttn: (val: string) => void;
  editBillingAddress: string;
  setEditBillingAddress: (val: string) => void;
  editFinanceEmail: string;
  setEditFinanceEmail: (val: string) => void;
  editDepartment: string;
  setEditDepartment: (val: string) => void;
  editInitials?: string;
  setEditInitials?: (val: string) => void;
  isEditing: boolean;
  setIsEditing: (val: boolean) => void;
  isSaving: boolean;
  handleSaveProfile: () => void;
  t: (en: string, bm: string) => string;
}

export function ProfileInfoTab({
  profile,
  editName,
  setEditName,
  editContact,
  setEditContact,
  editTo,
  setEditTo,
  selectedCompany,
  setSelectedCompany,
  editCompanyCode,
  setEditCompanyCode,
  language = 'bm',
  editAttn,
  setEditAttn,
  editBillingAddress,
  setEditBillingAddress,
  editFinanceEmail,
  setEditFinanceEmail,
  editDepartment,
  setEditDepartment,
  isEditing,
  setIsEditing,
  isSaving,
  handleSaveProfile,
  t,
}: ProfileInfoTabProps) {
  const { t: tKey } = useLanguage();
  // Told after leaving the field (Save leaves it too), not while the address is half typed.
  const [financeEmailLeft, setFinanceEmailLeft] = useState(false);
  const financeEmailInvalid = financeEmailLeft && isInvalidFinanceEmail(editFinanceEmail);
  return (
    <Card className="profile-section bg-card dark:bg-card/40 border border-secondary/80 dark:border-foreground/10 p-5 sm:p-6 shadow-sm space-y-5">
      <CardHeader className="profile-section-header batik-header flex flex-row items-center justify-between pb-4 border-b border-secondary/80 dark:border-foreground/10 p-0 space-y-0">
        <div>
          <CardTitle className="text-base sm:text-lg font-bold text-deep-forest dark:text-foreground">
            {t('Your details', 'Maklumat anda')}
          </CardTitle>
          <CardDescription className="microcopy-12 font-normal mt-0.5">
            {t('Default contact details used for quick catering invoice generation.', 'Maklumat perhubungan utama untuk penjanaan invois katering.')}
          </CardDescription>
        </div>
        {!isEditing ? (
          <Button
            onClick={() => setIsEditing(true)}
            variant="outline"
            size="sm"
            className="rounded-lg border-secondary text-deep-forest dark:text-foreground hover:bg-secondary font-bold text-xs gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{t('Edit Profile', 'Kemaskini')}</span>
          </Button>
        ) : (
          <div className="profile-info-actions">
            <Button
              onClick={() => setIsEditing(false)}
              variant="ghost"
              size="sm"
              className="rounded-lg text-stone hover:bg-secondary font-bold text-xs"
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              onClick={handleSaveProfile}
              disabled={isSaving}
              size="sm"
              className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-1.5"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{t('Save', 'Simpan')}</span>
            </Button>
          </div>
        )}
      </CardHeader>

      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 font-sans p-0 pt-0">
        {/* Full Name */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-fullname" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Full name *', 'Nama penuh *')}</span>
          </Label>
          {isEditing ? (
            <Input
              id="profile-fullname"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={t('Enter your full name', 'Masukkan nama penuh')}
              className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
            />
          ) : (
            <p className="profile-readonly text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.name || '—'}
            </p>
          )}
        </div>

        {/* Contact Phone */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-phone" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Phone number *', 'Nombor telefon *')}</span>
          </Label>
          {isEditing ? (
            <Input
              id="profile-phone"
              value={editContact}
              onChange={(e) => {
                const value = e.target.value;
                const numbers = value.replace(/\D/g, '');
                let formatted = numbers;
                if (numbers.length > 3) {
                  formatted = `${numbers.slice(0, 3)}-${numbers.slice(3)}`;
                }
                if (numbers.length > 6) {
                  formatted = `${numbers.slice(0, 3)}-${numbers.slice(3, 6)} ${numbers.slice(6, 10)}`;
                }
                setEditContact(formatted.slice(0, 12));
              }}
              placeholder="e.g. 012-345 6789"
              className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
            />
          ) : (
            <p className="profile-readonly text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.contact || '—'}
            </p>
          )}
        </div>

        {/* Company / Ministry */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-company-select" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Company / Ministry', 'Syarikat / kementerian')}</span>
          </Label>
          {isEditing ? (
            <div className="space-y-2">
              <Select
                value={selectedCompany}
                onValueChange={(val) => {
                  setSelectedCompany(val);
                  if (val !== 'other') {
                    setEditTo(val);
                    setEditCompanyCode?.(resolveVerifiedPetronasCode(val).companyCode);
                  } else {
                    setEditTo('');
                    setEditCompanyCode?.('');
                  }
                }}
              >
                <SelectTrigger id="profile-company-select" className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]">
                  <SelectValue placeholder={t('Select organization', 'Pilih organisasi')} />
                </SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)] max-h-64 sm:max-h-72 overflow-y-auto rounded-xl p-1.5 z-[100]">
                  {SAVED_COMPANIES.map((comp) => {
                    const parts = comp.split(', ');
                    const mainTitle = parts[0];
                    const subAddress = parts.slice(1).join(', ');
                    return (
                      <SelectItem key={comp} value={comp} className="py-2 px-2.5 my-0.5 rounded-lg text-left">
                        <div className="flex flex-col text-left pr-2 max-w-full overflow-hidden">
                          <span className="font-semibold text-xs sm:text-sm text-foreground leading-snug truncate">
                            {mainTitle}
                          </span>
                          {subAddress ? (
                            <span className="text-xs text-muted-foreground truncate mt-0.5 leading-tight">
                              {subAddress}
                            </span>
                          ) : null}
                        </div>
                      </SelectItem>
                    );
                  })}
                  <div className="h-px bg-secondary/80 dark:bg-secondary my-1" />
                  <div className="px-2.5 py-1 border-b border-card dark:border-secondary/70 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      {t('PETRONAS Group Entities', 'Entiti Kumpulan PETRONAS')}
                    </span>
                  </div>
                  {PETRONAS_COMPANIES.map((entity) => (
                    <SelectItem key={entity.code} value={entity.name} className="py-2 px-2.5 my-0.5 rounded-lg text-left">
                      <div className="flex items-center gap-2 text-left pr-2 max-w-full overflow-hidden">
                        <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">
                          {entity.code}
                        </span>
                        <span className="font-medium text-xs sm:text-sm text-foreground truncate">
                          {entity.name}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                  <div className="h-px bg-secondary/80 dark:bg-secondary my-1" />
                  <SelectItem value="other" className="text-amber-600 dark:text-amber-400 font-semibold py-2 px-2.5 rounded-lg">
                    {t('Other (Custom Entry)', 'Lain-lain (Taip Sendiri)')}
                  </SelectItem>
                </SelectContent>
              </Select>

              {selectedCompany === 'other' && (
                <Input
                  id="profile-custom-company"
                  aria-label={t('Custom Company Name', 'Nama Organisasi Custom')}
                  value={editTo}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEditTo(next);
                    setEditCompanyCode?.(resolveVerifiedPetronasCode(next).companyCode);
                  }}
                  placeholder={t('Type company or agency name', 'Taip nama syarikat/agensi')}
                  className="rounded-lg bg-card border-secondary text-sm font-semibold mt-2 h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
                />
              )}

              <PetronasCompanyFieldNotice
                companyValue={editTo}
                companyCode={editCompanyCode}
                language={language}
                onSelectCanonical={(canonicalName, code) => {
                  if (selectedCompany === 'other') {
                    setEditTo(applyCanonicalCompanyName(editTo, canonicalName));
                  } else {
                    setSelectedCompany(canonicalName);
                    setEditTo(canonicalName);
                  }
                  setEditCompanyCode?.(code);
                }}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="profile-readonly text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
                {profile?.to || '—'}
              </p>
              {(() => {
                const verifiedCode = profile
                  ? getVerifiedOrderCompanyCode({
                      to: profile.to,
                      companyCode: profile.companyCode,
                    })
                  : '';
                return verifiedCode ? (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 px-1">
                    {t('PETRONAS Code:', 'Kod PETRONAS:')}{' '}
                    <span className="font-mono">{verifiedCode}</span>
                  </p>
                ) : null;
              })()}
            </div>
          )}
        </div>

        {/* Division / Department */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-department" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Division / Department', 'Bahagian / jabatan')}</span>
          </Label>
          {isEditing ? (
            <Input
              id="profile-department"
              value={editDepartment}
              onChange={(e) => setEditDepartment(e.target.value)}
              placeholder={t('e.g. IT Department / Bahagian Sumber Manusia', 'Cth: Bahagian Teknologi Maklumat & Komunikasi')}
              className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
            />
          ) : (
            <p className="profile-readonly text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.department || profile?.division || '—'}
            </p>
          )}
        </div>

        {/* Attn: the head of the customer's company */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-attn" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{isEditing ? t("Attn: head or boss's name (optional)", 'Attn: nama ketua atau boss (pilihan)') : 'Attn'}</span>
          </Label>
          {isEditing ? (
            <Input
              id="profile-attn"
              value={editAttn}
              onChange={(e) => setEditAttn(e.target.value)}
              placeholder={t('e.g. Encik Ahmad / Puan Siti', 'Cth: Encik Ahmad / Puan Siti')}
              className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
            />
          ) : (
            <p className="profile-readonly text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.attn || '—'}
            </p>
          )}
        </div>

        {/* Finance office: gets every invoice of the next orders */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-finance-email" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{tKey(isEditing ? 'order_finance_email' : 'order_review_finance_email')}</span>
          </Label>
          {isEditing ? (
            <>
              <Input
                id="profile-finance-email"
                type="email"
                autoComplete="off"
                maxLength={FINANCE_EMAIL_MAX_LENGTH}
                value={editFinanceEmail}
                onChange={(e) => {
                  setFinanceEmailLeft(false);
                  setEditFinanceEmail(e.target.value);
                }}
                onBlur={() => setFinanceEmailLeft(true)}
                aria-invalid={financeEmailInvalid}
                aria-describedby={financeEmailInvalid ? 'profile-finance-email-error' : 'profile-finance-email-hint'}
                placeholder={tKey('order_finance_email_placeholder')}
                className="rounded-lg bg-card border-secondary text-sm font-semibold h-9 focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
              />
              {financeEmailInvalid
                ? <FormError id="profile-finance-email-error" message={tKey('order_finance_email_invalid')} />
                : <p id="profile-finance-email-hint" className="text-xs text-stone dark:text-muted-foreground">{tKey('order_finance_email_hint')}</p>}
            </>
          ) : (
            <p className="profile-readonly break-all text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.financeEmail || '—'}
            </p>
          )}
        </div>

        {/* Billing address: printed in the invoice "KEPADA / TO" box */}
        <div className="space-y-1.5">
          <Label htmlFor="profile-billing-address" className="text-xs font-bold text-stone dark:text-muted-foreground flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Company billing address', 'Alamat bil syarikat')}</span>
          </Label>
          {isEditing ? (
            <>
              <Textarea
                id="profile-billing-address"
                value={editBillingAddress}
                maxLength={BILLING_ADDRESS_MAX_LENGTH}
                rows={3}
                onChange={(e) => setEditBillingAddress(e.target.value)}
                aria-describedby="profile-billing-address-hint"
                placeholder={t('Full address, including postcode', 'Alamat penuh, termasuk poskod')}
                className="rounded-lg bg-card border-secondary text-sm font-semibold resize-none focus:ring-1 focus:ring-[var(--color-sunshine-cta)]"
              />
              <p id="profile-billing-address-hint" className="text-xs text-stone dark:text-muted-foreground">
                {t('Printed on your invoice and filled in on your next order.', 'Dicetak pada invois anda dan diisi automatik pada tempahan seterusnya.')}
              </p>
            </>
          ) : (
            <p className="profile-readonly whitespace-pre-line text-sm font-bold text-deep-forest dark:text-foreground bg-card dark:bg-background/40 p-3 rounded-lg border border-secondary/60 dark:border-foreground/5">
              {profile?.billingAddress || '—'}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
