"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Bell, CalendarDays, Camera, ChevronDown, ChevronLeft, ChevronRight, Heart, Home, LifeBuoy, LockKeyhole, LogOut, Mail, MapPin,
  MessageSquareText, Package, Phone, Plus, Settings, ShieldCheck, UserRound, X,
} from "lucide-react";
import { emptyAddress, useAccountStore, useUiStore } from "@zeptron/store";
import type { Address, NotificationChannel, UserProfile } from "@zeptron/types";
import { PageButton } from "@/components/common/ui";
import { useNav } from "@/hooks/useNav";
import { routes } from "@/lib/routes";

const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function AccountPage() {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const { profile, avatar, addresses, notificationChannel } = useAccountStore();
  const { updateProfile, setAvatar, saveAddress, removeAddress, setDefaultAddress, setNotificationChannel } = useAccountStore.getState();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState<UserProfile>(profile);
  const [addressDraft, setAddressDraft] = useState<Address>(() => emptyAddress(profile));
  const [editingAddressId, setEditingAddressId] = useState<number | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState({ current: "", next: "", confirm: "" });
  const railRef = useRef<HTMLDivElement | null>(null);

  // Header account menu deep-links here with #za-account-*.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) window.requestAnimationFrame(() => window.requestAnimationFrame(() => jump(id)));
  }, []);

  const initials = `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase();
  const channels: { key: NotificationChannel; label: string; detail: string; Icon: typeof Mail }[] = [
    { key: "whatsapp", label: "WhatsApp Updates", detail: `Order and account updates to ${profile.mobile}`, Icon: MessageSquareText },
    { key: "email", label: "Email Updates", detail: `Order and account updates to ${profile.email}`, Icon: Mail },
  ];

  const uploadAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("Choose an image file for your profile photo."); input.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === "string") setAvatar(reader.result); };
    reader.onerror = () => showToast("That photo could not be opened.");
    reader.readAsDataURL(file);
    input.value = "";
  };

  const beginAddress = (address?: Address) => {
    setAddressDraft(address ? { ...address } : { ...emptyAddress(profile), isDefault: addresses.length === 0 });
    setEditingAddressId(address?.id ?? 0);
    setDeleteConfirmId(null);
  };
  const submitAddress = (event: FormEvent) => {
    event.preventDefault();
    if (editingAddressId === null) return;
    const isNew = editingAddressId === 0;
    saveAddress({ ...addressDraft, id: editingAddressId });
    setEditingAddressId(null);
    showToast(isNew ? "Address added to your account." : "Address details updated.");
  };
  const submitProfile = (event: FormEvent) => {
    event.preventDefault();
    updateProfile(profileDraft);
    setEditingProfile(false);
    showToast("Your profile details have been saved.");
  };
  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    if (password.next.length < 8) return showToast("Choose a password with at least 8 characters.");
    if (password.next !== password.confirm) return showToast("The new password entries do not match.");
    setPassword({ current: "", next: "", confirm: "" });
    setPasswordOpen(false);
    showToast("Password updated in this preview.");
  };

  const addr = (key: keyof Address) => (event: { target: { value: string } }) => setAddressDraft({ ...addressDraft, [key]: event.target.value });

  return (
    <>
      <nav className="za-account-breadcrumb" aria-label="Breadcrumb"><button type="button" onClick={() => nav.go(routes.home)}>Home</button><ChevronRight size={12} /><span>My Account</span><ChevronRight size={12} /><strong>My Profile</strong></nav>
      <header className="za-account-heading">
        <div className="za-account-heading-copy"><div className="za-eyebrow">Your AeroPartHub account</div><h1>My Profile</h1><p>Manage your account details and preferences.</p></div>
        <div className="za-account-heading-banner" aria-hidden="true">
          <span className="za-account-banner-orbit" />
          <div className="za-account-banner-card"><span className="za-account-banner-avatar"><UserRound size={34} /></span><span className="za-account-banner-lines"><i /><i /></span><Settings className="za-account-banner-settings" size={25} /></div>
        </div>
      </header>

      <div className="za-account-layout">
        <aside className="za-account-sidebar">
          <div className="za-account-sidebar-profile">
            <span className="za-account-avatar za-account-avatar-sidebar">{avatar ? <img src={avatar} alt="" /> : initials}</span>
            <strong>{profile.firstName} {profile.lastName}</strong>
            <span className="za-account-sidebar-email">{profile.email}</span>
          </div>
          <button type="button" className="za-account-sidebar-toggle" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((o) => !o)}>Account menu <ChevronDown size={14} /></button>
          <nav className={sidebarOpen ? "open" : ""} aria-label="Account navigation">
            <span className="za-account-sidebar-label">ACCOUNT</span>
            <button type="button" className="active" onClick={() => { setSidebarOpen(false); jump("za-account-profile"); }}><UserRound size={15} />My Profile</button>
            <button type="button" onClick={() => nav.go(routes.orders)}><Package size={15} />My Orders</button>
            <button type="button" onClick={() => nav.go(routes.wishlist)}><Heart size={15} />My Wishlist</button>
            <button type="button" onClick={() => { setSidebarOpen(false); jump("za-account-addresses"); }}><MapPin size={15} />Saved Addresses</button>
            <button type="button" onClick={() => { setSidebarOpen(false); jump("za-account-security"); }}><LockKeyhole size={15} />Account Security</button>
            <button type="button" onClick={() => nav.go(routes.support)}><LifeBuoy size={15} />Help &amp; Support</button>
            <button type="button" className="za-account-sidebar-logout" onClick={() => { nav.go(routes.login); showToast("You’ve signed out of this preview."); }}><LogOut size={15} />Log Out</button>
          </nav>
        </aside>

        <div className="za-account-main">
          <section className="za-card za-account-section za-account-profile-card" id="za-account-profile">
            <div className="za-card-head">
              <div className="za-account-section-title"><UserRound size={20} /><span><h2>Personal Information</h2><small>Update your personal details</small></span></div>
              <PageButton onClick={() => { setProfileDraft(profile); setEditingProfile(true); }}><span className="za-account-edit-icon">✎</span> Edit</PageButton>
            </div>
            <div className="za-account-profile-body">
              <div className="za-account-avatar-wrap">
                <span className="za-account-avatar za-account-avatar-large">{avatar ? <img src={avatar} alt="" /> : initials}</span>
                <label className="za-profile-avatar-upload" title="Upload profile photo"><input type="file" accept="image/*" aria-label="Upload profile photo" onChange={uploadAvatar} /><Camera size={13} /></label>
              </div>
              {editingProfile ? (
                <form className="za-account-profile-edit" onSubmit={submitProfile}>
                  {([["firstName", "First name", "text"], ["lastName", "Last name", "text"], ["email", "Email address", "email"], ["mobile", "Mobile number", "tel"], ["alternateContact", "Alternate contact (optional)", "tel"]] as const).map(([key, label, type]) => (
                    <label className="za-account-field" key={key}><span>{label}</span><input type={type} value={profileDraft[key]} required={key !== "alternateContact"} onChange={(e) => setProfileDraft({ ...profileDraft, [key]: e.target.value })} /></label>
                  ))}
                  <div className="za-account-form-actions"><PageButton primary>Save Changes</PageButton><PageButton onClick={() => { setProfileDraft(profile); setEditingProfile(false); }}>Cancel</PageButton></div>
                </form>
              ) : (
                <div className="za-account-profile-details">
                  <h3>{profile.firstName} {profile.lastName}</h3>
                  <span><Mail size={14} />{profile.email}</span>
                  <span><Phone size={14} />{profile.mobile}</span>
                </div>
              )}
              <div className="za-account-membership"><span><CalendarDays size={14} />Member since Jan 2024</span><span><MapPin size={14} />India</span></div>
            </div>
          </section>

          <section className="za-card za-account-section" id="za-account-addresses">
            <div className="za-card-head">
              <div className="za-account-section-title"><MapPin size={20} /><span><h2>Saved Addresses</h2><small>Manage your delivery addresses</small></span></div>
              <PageButton primary onClick={() => beginAddress()}><Plus size={13} /> Add New Address</PageButton>
            </div>
            <div className="za-card-body">
              {addresses.length ? (
                <div className="za-account-address-carousel">
                  {addresses.length > 2 && <button className="za-account-address-arrow left" type="button" aria-label="Show previous addresses" onClick={() => railRef.current?.scrollBy({ left: -280, behavior: "smooth" })}><ChevronLeft size={16} /></button>}
                  <div className="za-account-address-rail" ref={railRef}>
                    {addresses.map((a) => (
                      <article className="za-account-address-card" key={a.id}>
                        <div className="za-account-address-top"><span><Home size={14} />{a.type}</span>{a.isDefault && <span className="za-account-address-type default">Default</span>}</div>
                        <strong>{a.recipient}</strong><span>{a.phone}</span>
                        <p>{a.line1}{a.line2 && <><br />{a.line2}</>}<br />{a.city}, {a.state} {a.postalCode}</p>
                        {deleteConfirmId === a.id ? (
                          <div className="za-account-delete-confirm"><span>Delete this saved address?</span>
                            <button type="button" onClick={() => { removeAddress(a.id); setDeleteConfirmId(null); showToast("Saved address removed."); }}>Delete</button>
                            <button type="button" onClick={() => setDeleteConfirmId(null)}>Cancel</button>
                          </div>
                        ) : (
                          <div className="za-account-address-actions">
                            <button type="button" onClick={() => beginAddress(a)}>Edit</button>
                            <button type="button" onClick={() => setDeleteConfirmId(a.id)}>Delete</button>
                            {!a.isDefault && <button type="button" onClick={() => setDefaultAddress(a.id)}>Set as Default</button>}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  {addresses.length > 2 && <button className="za-account-address-arrow right" type="button" aria-label="Show more addresses" onClick={() => railRef.current?.scrollBy({ left: 280, behavior: "smooth" })}><ChevronRight size={16} /></button>}
                </div>
              ) : (
                <div className="za-account-address-empty"><MapPin size={21} /><strong>No saved addresses yet</strong><span>Add an address for a faster checkout.</span></div>
              )}

              {editingAddressId !== null && (
                <form className="za-account-address-form" onSubmit={submitAddress}>
                  <div className="za-account-address-form-heading"><strong>{editingAddressId === 0 ? "Add New Address" : "Edit Address"}</strong><button type="button" aria-label="Close address form" onClick={() => setEditingAddressId(null)}><X size={16} /></button></div>
                  <div className="za-account-form-grid">
                    <label className="za-account-field"><span>Recipient name</span><input required value={addressDraft.recipient} onChange={addr("recipient")} /></label>
                    <label className="za-account-field"><span>Phone number</span><input required type="tel" value={addressDraft.phone} onChange={addr("phone")} /></label>
                    <label className="za-account-field full"><span>Address line 1</span><input required value={addressDraft.line1} onChange={addr("line1")} /></label>
                    <label className="za-account-field full"><span>Address line 2 (optional)</span><input value={addressDraft.line2} onChange={addr("line2")} /></label>
                    <label className="za-account-field"><span>City</span><input required value={addressDraft.city} onChange={addr("city")} /></label>
                    <label className="za-account-field"><span>State</span><input required value={addressDraft.state} onChange={addr("state")} /></label>
                    <label className="za-account-field"><span>Postal code</span><input required inputMode="numeric" maxLength={6} value={addressDraft.postalCode} onChange={(e) => setAddressDraft({ ...addressDraft, postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })} /></label>
                    <label className="za-account-field"><span>Address type</span>
                      <select value={addressDraft.type} onChange={(e) => setAddressDraft({ ...addressDraft, type: e.target.value as Address["type"] })}><option>Home</option><option>Office</option><option>Warehouse</option><option>Other</option></select>
                    </label>
                    <label className="za-account-default-check"><input type="checkbox" checked={addressDraft.isDefault} onChange={(e) => setAddressDraft({ ...addressDraft, isDefault: e.target.checked })} /><span>Set as default address</span></label>
                  </div>
                  <div className="za-account-form-actions"><PageButton primary>Save Address</PageButton><PageButton onClick={() => setEditingAddressId(null)}>Cancel</PageButton></div>
                </form>
              )}
            </div>
          </section>

          <div className="za-account-bottom-grid">
            <section className="za-card za-account-section" id="za-account-notifications">
              <div className="za-card-head"><div className="za-account-section-title"><Bell size={20} /><span><h2>Notification Preferences</h2><small>Choose one preferred channel for receiving account and order updates from AeroPartHub.</small></span></div></div>
              <div className="za-card-body za-account-preferences" role="radiogroup" aria-label="Preferred notification channel">
                {channels.map(({ key, label, detail, Icon }) => (
                  <label className={`za-account-preference-row${notificationChannel === key ? " selected" : ""}`} key={key}>
                    <span className="za-account-preference-icon"><Icon size={18} /></span>
                    <span className="za-account-preference-copy"><strong>{label}</strong><small>{detail}</small></span>
                    <input type="radio" name="account-notification-channel" value={key} checked={notificationChannel === key} onChange={() => setNotificationChannel(key)} />
                  </label>
                ))}
                <small className="za-account-saved-note">Your selection is saved in this preview.</small>
              </div>
            </section>

            <section className="za-card za-account-section" id="za-account-security">
              <div className="za-card-head"><div className="za-account-section-title"><ShieldCheck size={20} /><span><h2>Account Security</h2><small>Keep your account safe and secure</small></span></div></div>
              <div className="za-card-body za-account-security-body">
                {!passwordOpen ? (
                  <button className="za-account-security-row" type="button" onClick={() => setPasswordOpen(true)}><span><LockKeyhole size={15} /><strong>Change Password</strong></span><ChevronRight size={15} /></button>
                ) : (
                  <form className="za-account-password-form" onSubmit={submitPassword}>
                    <label className="za-account-field"><span>Current password</span><input required type="password" autoComplete="current-password" value={password.current} onChange={(e) => setPassword({ ...password, current: e.target.value })} /></label>
                    <label className="za-account-field"><span>New password</span><input required type="password" minLength={8} autoComplete="new-password" value={password.next} onChange={(e) => setPassword({ ...password, next: e.target.value })} /></label>
                    <label className="za-account-field"><span>Confirm new password</span><input required type="password" minLength={8} autoComplete="new-password" value={password.confirm} onChange={(e) => setPassword({ ...password, confirm: e.target.value })} /></label>
                    <div className="za-account-form-actions"><PageButton primary>Save Password</PageButton><PageButton onClick={() => { setPasswordOpen(false); setPassword({ current: "", next: "", confirm: "" }); }}>Cancel</PageButton></div>
                  </form>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
