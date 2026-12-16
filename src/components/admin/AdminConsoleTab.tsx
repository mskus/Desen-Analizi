import React, { useEffect, useMemo, useState } from 'react';
import { NumericInput } from '../common/NumericInput';
import {
  AccountInvite,
  DemoSession,
  GmailMessageSummary,
  MailLogRecord,
  PlanTier,
  PricingCatalog,
  SiteBrandingSeoConfig,
  SubscriptionRequest,
  SupportTicket,
  SupportTicketStatus,
  UserPermissions,
  UserProfile,
  UserRole,
} from '../../types';
import {
  connectAdminGmailAccount,
  getDefaultPermissionsForRole,
  getGmailAccessToken,
  getGmailConnectedEmail,
} from '../../services/authService';
import {
  fetchRecentGmailMessages,
  generateEmailTemplate,
  GmailAuthExpiredError,
  sendGmailNotification,
  subscribeToMailLogs,
} from '../../services/gmailService';
import {
  adminCreateAccountInvite,
  adminDeleteAccountInvite,
  adminProcessSubscriptionRequest,
  adminUpdateUserProfile,
  savePricingCatalog,
  subscribeToAccountInvites,
  subscribeToAllUsers,
  subscribeToDemoSessions,
  subscribeToSubscriptionRequests,
} from '../../services/membershipService';
import {
  deleteSupportTicket,
  replyToSupportTicket,
  subscribeToAllSupportTickets,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_STATUS_LABELS,
  updateSupportTicketStatus,
} from '../../services/supportService';
import {
  AccessLogItem,
  logActivityEvent,
  subscribeToAccessLogs,
} from '../../services/loggingService';
import {
  compressBrandImageToDataUrl,
  DEFAULT_SITE_CONFIG,
  extractMetaContentToken,
  saveSiteConfig,
} from '../../services/siteConfigService';
import { AccessLogsTab } from '../AccessLogsTab';
import { CadWorkspaceLayout, CadSidebarSection } from '../ui/StudioPrimitives';
import {
  Users,
  Mail,
  CreditCard,
  Activity,
  ShieldCheck,
  UserPlus,
  Search,
  Send,
  RefreshCw,
  Check,
  X,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Save,
  LifeBuoy,
  MessageSquare,
  BarChart3,
  Globe,
  Upload,
  Image as ImageIcon,
  RotateCcw,
  Eye,
  EyeOff,
} from 'lucide-react';

interface AdminConsoleTabProps {
  currentProfile: UserProfile;
  pricingCatalog: PricingCatalog;
  siteConfig?: SiteBrandingSeoConfig;
  onSelectPatternById?: (patternId: string) => void;
  onForceLogoutAll?: () => Promise<void>;
}

type AdminSection = 'users' | 'stats' | 'support' | 'gmail' | 'billing' | 'branding' | 'logs';

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Süper Yönetici',
  admin: 'Yönetici',
  pro: 'Pro Tasarımcı',
  starter: 'Atölye Üyesi',
  viewer: 'İzleyici (Salt Okunur)',
  suspended: 'Askıya Alınmış',
};

const PLAN_LABELS: Record<PlanTier, string> = {
  demo: 'Demo',
  atolye: 'Atölye',
  pro: 'Profesyonel 3D CAD',
  kurumsal: 'Kurumsal Fabrika',
};

const PERMISSION_LABELS: { key: keyof UserPermissions; label: string }[] = [
  { key: 'canUse3D', label: '3D Simülasyon' },
  { key: 'canSavePatterns', label: 'Desen Kaydet' },
  { key: 'canDeletePatterns', label: 'Desen Sil' },
  { key: 'canManageMachines', label: 'Makine Ayarı' },
  { key: 'canExport', label: 'PDF / CSV İndir' },
  { key: 'canViewLogs', label: 'Logları Gör' },
  { key: 'canManageUsers', label: 'Kullanıcı Yönet' },
];

export const AdminConsoleTab: React.FC<AdminConsoleTabProps> = ({
  currentProfile,
  pricingCatalog,
  siteConfig = DEFAULT_SITE_CONFIG,
  onSelectPatternById,
  onForceLogoutAll,
}) => {
  const [section, setSection] = useState<AdminSection>('users');
  const [kvkkMaskEnabled, setKvkkMaskEnabled] = useState<boolean>(true);

  // Firestore Admin Collections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<AccountInvite[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [demoSessions, setDemoSessions] = useState<DemoSession[]>([]);
  const [mailLogs, setMailLogs] = useState<MailLogRecord[]>([]);

  // Users search/edit state
  const [userSearch, setUserSearch] = useState('');
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteCompany, setInviteCompany] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('pro');
  const [invitePlan, setInvitePlan] = useState<PlanTier>('pro');
  const [inviteDays, setInviteDays] = useState<number>(365);
  const [creatingInvite, setCreatingInvite] = useState(false);

  // Gmail API state (in-memory token only)
  const [gmailToken, setGmailToken] = useState<string | null>(() => getGmailAccessToken());
  const [gmailEmail, setGmailEmail] = useState<string | null>(() => getGmailConnectedEmail());
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [loadingGmailInbox, setLoadingGmailInbox] = useState(false);
  const [gmailSearch, setGmailSearch] = useState('');
  const [gmailNotice, setGmailNotice] = useState<string | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);

  // Gmail composer + mandatory confirmation modal
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [mailTemplateType, setMailTemplateType] = useState<MailLogRecord['templateType']>('activation');
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingMail, setSendingMail] = useState(false);

  // Pricing catalog draft editor
  const [catalogDraft, setCatalogDraft] = useState<PricingCatalog>(pricingCatalog);
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Support tickets state (Super Admin inbox)
  const isSuperAdminAccount =
    currentProfile.role === 'super_admin' ||
    currentProfile.email.trim().toLowerCase() === 'msafakkus@gmail.com';
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [supportFilter, setSupportFilter] = useState<'all' | SupportTicketStatus>('all');
  const [supportSearch, setSupportSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Usage statistics & activity history feed
  const [accessLogs, setAccessLogs] = useState<AccessLogItem[]>([]);
  const [statsActivitySearch, setStatsActivitySearch] = useState('');
  const [statsActivityTypeFilter, setStatsActivityTypeFilter] = useState<'all' | 'patterns' | 'auth' | 'admin'>('all');

  // Branding, Logo, Favicon & Search Console SEO config
  const [siteConfigDraft, setSiteConfigDraft] = useState<SiteBrandingSeoConfig>(siteConfig);
  const [savingSiteConfig, setSavingSiteConfig] = useState(false);
  const [uploadingImageField, setUploadingImageField] = useState<'logoUrl' | 'faviconUrl' | null>(null);

  useEffect(() => {
    setCatalogDraft(pricingCatalog);
  }, [pricingCatalog]);

  useEffect(() => {
    setSiteConfigDraft(siteConfig);
  }, [siteConfig]);

  useEffect(() => {
    const unsubUsers = subscribeToAllUsers(setUsers);
    const unsubInvites = subscribeToAccountInvites(setInvites);
    const unsubReqs = subscribeToSubscriptionRequests(setRequests);
    const unsubDemos = subscribeToDemoSessions(setDemoSessions);
    const unsubMails = subscribeToMailLogs(setMailLogs);
    const unsubLogs = subscribeToAccessLogs(setAccessLogs, 200);
    const unsubSupport = isSuperAdminAccount
      ? subscribeToAllSupportTickets(setSupportTickets)
      : () => {};
    return () => {
      unsubUsers();
      unsubInvites();
      unsubReqs();
      unsubDemos();
      unsubMails();
      unsubLogs();
      unsubSupport();
    };
  }, [isSuperAdminAccount]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4000);
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.company || '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const pendingReqCount = requests.filter((r) => r.status === 'pending').length;
  const openSupportCount = supportTickets.filter((t) => t.status === 'open').length;

  const filteredSupportTickets = useMemo(() => {
    const q = supportSearch.trim().toLowerCase();
    return supportTickets.filter((t) => {
      if (supportFilter !== 'all' && t.status !== supportFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.message.toLowerCase().includes(q) ||
        (t.company || '').toLowerCase().includes(q)
      );
    });
  }, [supportTickets, supportFilter, supportSearch]);

  const activeTicket =
    filteredSupportTickets.find((t) => t.id === selectedTicketId) ||
    filteredSupportTickets[0] ||
    null;

  const handleSendSupportReply = async (nextStatus: SupportTicketStatus = 'answered') => {
    if (!activeTicket || !isSuperAdminAccount) return;
    if (replyDraft.trim().length < 2) {
      showToast('Lütfen göndermeden önce yanıt metnini yazın.');
      return;
    }
    setSendingReply(true);
    try {
      await replyToSupportTicket({
        ticket: activeTicket,
        replyMessage: replyDraft,
        adminProfile: currentProfile,
        nextStatus,
      });
      setReplyDraft('');
      showToast(`${activeTicket.email} destek talebine yanıt kaydedildi.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Yanıt gönderilemedi.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleSaveUserEdits = async () => {
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await adminUpdateUserProfile(editingUser.uid, {
        role: editingUser.role,
        plan: editingUser.plan,
        status: editingUser.status,
        permissions: editingUser.permissions,
        expiresAt: editingUser.expiresAt || null,
        notes: editingUser.notes || '',
      });
      logActivityEvent({
        type: 'role_changed',
        actionTitle: 'Kullanıcı Yetkisi Güncellendi',
        details: `${editingUser.email} → Rol: ${ROLE_LABELS[editingUser.role]} · Paket: ${PLAN_LABELS[editingUser.plan]} · Durum: ${editingUser.status}`,
        tabName: 'Yönetici Paneli',
        updatePresence: false,
      }).catch(() => {});
      showToast(`${editingUser.email} yetkileri kaydedildi.`);

      // Prepare optional Gmail role notification
      const tpl = generateEmailTemplate('role_update', {
        recipientName: editingUser.displayName,
        planLabel: PLAN_LABELS[editingUser.plan],
        roleLabel: ROLE_LABELS[editingUser.role],
      });
      setMailTo(editingUser.email);
      setMailTemplateType('role_update');
      setMailSubject(tpl.subject);
      setMailBody(tpl.bodyText);
      setEditingUser(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Yetki güncellenemedi.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('Geçerli bir davet e-posta adresi girin.');
      return;
    }
    setCreatingInvite(true);
    try {
      await adminCreateAccountInvite({
        email: cleanEmail,
        displayName: inviteName.trim(),
        company: inviteCompany.trim(),
        role: inviteRole,
        plan: invitePlan,
        durationDays: inviteDays,
        permissions: getDefaultPermissionsForRole(inviteRole),
        invitedBy: currentProfile.email,
      });
      const tpl = generateEmailTemplate('invite', {
        recipientName: inviteName.trim() || cleanEmail,
        planLabel: PLAN_LABELS[invitePlan],
        roleLabel: ROLE_LABELS[inviteRole],
      });
      setMailTo(cleanEmail);
      setMailTemplateType('invite');
      setMailSubject(tpl.subject);
      setMailBody(tpl.bodyText);

      setInviteEmail('');
      setInviteName('');
      setInviteCompany('');
      showToast(`${cleanEmail} için ön yetkilendirme daveti kaydedildi. Gmail Merkezinden davet maili gönderebilirsiniz.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Davet oluşturulamadı.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleConnectGmail = async () => {
    setConnectingGmail(true);
    setGmailError(null);
    setGmailNotice(null);
    try {
      const { email, accessToken } = await connectAdminGmailAccount();
      setGmailToken(accessToken);
      setGmailEmail(email);
      setGmailNotice(`Gmail bağlantısı aktif: ${email}`);
      await loadGmailMessages(accessToken, gmailSearch);
    } catch (err) {
      setGmailError(
        err instanceof Error ? err.message : 'Gmail bağlantısı kurulamadı. Lütfen açılır pencereye izin verin.'
      );
    } finally {
      setConnectingGmail(false);
    }
  };

  const loadGmailMessages = async (tokenOverride?: string | null, q = '') => {
    const activeToken = tokenOverride ?? gmailToken;
    if (!activeToken) return;
    setLoadingGmailInbox(true);
    setGmailError(null);
    try {
      const list = await fetchRecentGmailMessages(activeToken, q, 15);
      setGmailMessages(list);
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        setGmailToken(null);
        setGmailEmail(null);
        setGmailError(err.message);
      } else {
        setGmailError(err instanceof Error ? err.message : 'Gmail mesajları alınamadı.');
      }
    } finally {
      setLoadingGmailInbox(false);
    }
  };

  const handleConfirmAndSendGmail = async () => {
    if (!gmailToken) {
      setConfirmSendOpen(false);
      setGmailError('Mail göndermek için önce Gmail hesabınızı bağlayın.');
      return;
    }
    setSendingMail(true);
    setGmailError(null);
    setGmailNotice(null);
    try {
      await sendGmailNotification(gmailToken, gmailEmail || currentProfile.email, {
        to: mailTo,
        subject: mailSubject,
        bodyText: mailBody,
        templateType: mailTemplateType,
      });
      logActivityEvent({
        type: 'gmail_sent',
        actionTitle: 'Yönetici Gmail Bildirimi Gönderdi',
        details: `Alıcı: ${mailTo} · Konu: ${mailSubject}`,
        tabName: 'Gmail Merkezi',
        updatePresence: false,
      }).catch(() => {});
      setConfirmSendOpen(false);
      setGmailNotice(`E-posta ${mailTo} adresine başarıyla gönderildi.`);
      await loadGmailMessages(gmailToken, gmailSearch);
    } catch (err) {
      setConfirmSendOpen(false);
      if (err instanceof GmailAuthExpiredError) {
        setGmailToken(null);
        setGmailEmail(null);
      }
      setGmailError(err instanceof Error ? err.message : 'Gmail gönderimi başarısız oldu.');
    } finally {
      setSendingMail(false);
    }
  };

  const handleProcessRequest = async (
    req: SubscriptionRequest,
    decision: 'approved' | 'rejected'
  ) => {
    try {
      const matchedUser = users.find((u) => u.email.toLowerCase() === req.email.toLowerCase());
      const { expiresAtIso } = await adminProcessSubscriptionRequest({
        request: req,
        decision,
        adminEmail: currentProfile.email,
        matchedUserUid: matchedUser?.uid,
      });

      logActivityEvent({
        type: 'subscription_approved',
        actionTitle:
          decision === 'approved' ? 'Üyelik Talebi Onaylandı' : 'Üyelik Talebi Reddedildi',
        details: `${req.email} · ${PLAN_LABELS[req.plan]} (${req.billingCycle === 'yearly' ? 'Yıllık' : 'Aylık'})`,
        tabName: 'Yönetici Paneli',
        updatePresence: false,
      }).catch(() => {});

      if (decision === 'approved') {
        const tpl = generateEmailTemplate('activation', {
          recipientName: req.fullName,
          planLabel: PLAN_LABELS[req.plan],
          roleLabel: req.plan === 'atolye' ? 'Atölye Üyesi' : 'Pro Tasarımcı',
          expiresAtText: expiresAtIso ? new Date(expiresAtIso).toLocaleDateString('tr-TR') : undefined,
        });
        setMailTo(req.email);
        setMailTemplateType('activation');
        setMailSubject(tpl.subject);
        setMailBody(tpl.bodyText);
        showToast(`${req.email} aboneliği aktifleştirildi! Gmail sekmesinden aktivasyon maili gönderebilirsiniz.`);
      } else {
        showToast(`${req.email} başvurusu reddedildi.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Talep işlenemedi.');
    }
  };

  const handleSavePricing = async () => {
    setSavingCatalog(true);
    try {
      await savePricingCatalog(catalogDraft, currentProfile.email);
      showToast('Paket fiyatları ve Havale/EFT banka bilgileri güncellendi.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Fiyat kataloğu kaydedilemedi.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleBrandImageUpload = async (
    file: File | undefined,
    field: 'logoUrl' | 'faviconUrl'
  ) => {
    if (!file) return;
    setUploadingImageField(field);
    try {
      const maxDim = field === 'faviconUrl' ? 96 : 180;
      const dataUrl = await compressBrandImageToDataUrl(file, maxDim);
      setSiteConfigDraft((prev) => ({ ...prev, [field]: dataUrl }));
      showToast(field === 'logoUrl' ? 'Logo görseli hazırlandı.' : 'Sekme ikonu hazırlandı.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    } finally {
      setUploadingImageField(null);
    }
  };

  const handleSaveSiteConfig = async () => {
    setSavingSiteConfig(true);
    try {
      await saveSiteConfig(
        {
          ...siteConfigDraft,
          googleVerification: extractMetaContentToken(siteConfigDraft.googleVerification),
          yandexVerification: extractMetaContentToken(siteConfigDraft.yandexVerification),
          bingVerification: extractMetaContentToken(siteConfigDraft.bingVerification),
        },
        currentProfile.email
      );
      showToast('Marka logosu, site ikonu ve arama motoru SEO doğrulama bilgileri yayınlandı.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Marka ve SEO ayarları kaydedilemedi.');
    } finally {
      setSavingSiteConfig(false);
    }
  };

  const applyTemplate = (type: MailLogRecord['templateType']) => {
    const matched = users.find((u) => u.email.toLowerCase() === mailTo.trim().toLowerCase());
    const tpl = generateEmailTemplate(type, {
      recipientName: matched?.displayName || 'Değerli Kullanıcı',
      planLabel: matched ? PLAN_LABELS[matched.plan] : 'Profesyonel 3D CAD',
      roleLabel: matched ? ROLE_LABELS[matched.role] : 'Pro Tasarımcı',
    });
    setMailTemplateType(type);
    setMailSubject(tpl.subject);
    setMailBody(tpl.bodyText);
  };

  const adminSidebar = (
    <>
      <CadSidebarSection title="Yönetim Bölümleri">
        <div className="space-y-1">
          {(
            [
              {
                id: 'users',
                label: 'Kullanıcılar & Yetki',
                icon: Users,
                count: users.length,
              },
              {
                id: 'stats',
                label: 'Kullanım & İstatistik',
                icon: BarChart3,
                count: accessLogs.length > 0 ? accessLogs.length : undefined,
              },
              {
                id: 'support',
                label: 'Destek Mesajları',
                icon: LifeBuoy,
                count: openSupportCount > 0 ? openSupportCount : undefined,
                highlight: openSupportCount > 0,
              },
              {
                id: 'gmail',
                label: 'Gmail Merkezi',
                icon: Mail,
                count: undefined,
              },
              {
                id: 'billing',
                label: 'Ödeme & Fiyatlar',
                icon: CreditCard,
                count: pendingReqCount > 0 ? pendingReqCount : undefined,
                highlight: pendingReqCount > 0,
              },
              {
                id: 'branding',
                label: 'Marka, Logo & SEO',
                icon: Globe,
                count: undefined,
              },
              {
                id: 'logs',
                label: 'Demo & Canlı Loglar',
                icon: Activity,
                count: demoSessions.length > 0 ? demoSessions.length : undefined,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3D5A80] text-[#E0FBFC]'
                    : 'bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-[#F1F5F9] border border-[#324056]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 ${
                      'highlight' in item && item.highlight && !active
                        ? 'text-[#EE6C4D] font-bold'
                        : active
                        ? 'text-[#E0FBFC]/90'
                        : 'text-[#7C90AA]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Sistem Özeti">
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Kayıtlı Hesap</span>
            <span className="font-mono font-semibold text-[#E0FBFC] tabular-nums">
              {users.length}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Bekleyen Talep</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                pendingReqCount > 0 ? 'text-[#EE6C4D]' : 'text-[#98C1D9]'
              }`}
            >
              {pendingReqCount}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#7C90AA]">Demo Oturumu</span>
            <span className="font-mono text-[#F1F5F9] tabular-nums">{demoSessions.length}</span>
          </div>
        </div>
      </CadSidebarSection>

      <CadSidebarSection title="Aktif Yönetici">
        <div className="flex items-center gap-2 text-xs text-[#E0FBFC]">
          <ShieldCheck className="w-4 h-4 text-[#98C1D9] shrink-0" />
          <span className="font-mono text-[11px] truncate" title={currentProfile.email}>
            {currentProfile.email}
          </span>
        </div>
      </CadSidebarSection>
    </>
  );

  return (
    <CadWorkspaceLayout
      title="Yönetici Konsolu"
      subtitle="Yetki, ödeme & kurumsal mail"
      meta={`${users.length} hesap · ${pendingReqCount} bekleyen`}
      sidebar={adminSidebar}
      mobileTriggerLabel="Yönetim Bölümleri"
    >
      <div className="space-y-4">
      {toastMsg && (
        <div className="bg-emerald-950/70 border border-emerald-700/80 text-emerald-100 px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* SECTION 1: USERS & RBAC AUTHORIZATION */}
      {section === 'users' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left 8 cols: Registered Users Table */}
          <div className="xl:col-span-8 bg-[#1D2432] border border-[#324056] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#253042] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-[#F1F5F9]">Kayıtlı Kullanıcılar ve Yetki Matrisi</h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="E-posta, ad veya firma ara..."
                  className="w-full bg-[#151B26] border border-[#324056] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#151B26] border-b border-[#324056] text-[#A7B7CC]">
                    <th className="py-2.5 px-4 font-semibold">Kullanıcı</th>
                    <th className="py-2.5 px-3 font-semibold">Rol</th>
                    <th className="py-2.5 px-3 font-semibold">Paket</th>
                    <th className="py-2.5 px-3 font-semibold">Durum</th>
                    <th className="py-2.5 px-3 font-semibold">Bitiş</th>
                    <th className="py-2.5 px-4 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#253042]">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#A7B7CC]">
                        Henüz eşleşen kullanıcı bulunmuyor.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-[#293241]/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#F1F5F9]">{u.displayName}</div>
                          <div className="font-mono text-[11px] text-[#A7B7CC]">{u.email}</div>
                          {u.company && (
                            <div className="text-[11px] text-[#7C90AA]">{u.company}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-medium text-[#F1F5F9]">
                          {ROLE_LABELS[u.role]}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#98C1D9]">
                          {PLAN_LABELS[u.plan]}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                              u.status === 'active'
                                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/70'
                                : u.status === 'pending'
                                ? 'bg-amber-950/70 text-amber-300 border border-amber-800/70'
                                : 'bg-rose-950/70 text-rose-300 border border-rose-800/70'
                            }`}
                          >
                            {u.status === 'active'
                              ? 'Aktif'
                              : u.status === 'pending'
                              ? 'Onay Bekliyor'
                              : u.status === 'expired'
                              ? 'Süresi Doldu'
                              : 'Askıda'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[#A7B7CC] tabular-nums">
                          {u.expiresAt
                            ? new Date(u.expiresAt).toLocaleDateString('tr-TR')
                            : 'Sınırsız'}
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingUser({ ...u })}
                            className="px-2.5 py-1 rounded bg-[#3D5A80]/30 hover:bg-[#3D5A80]/55 border border-[#98C1D9]/35 text-[#E0FBFC] font-semibold cursor-pointer transition-colors"
                          >
                            Yetkilendir
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMailTo(u.email);
                              const tpl = generateEmailTemplate('activation', {
                                recipientName: u.displayName,
                                planLabel: PLAN_LABELS[u.plan],
                                roleLabel: ROLE_LABELS[u.role],
                              });
                              setMailTemplateType('activation');
                              setMailSubject(tpl.subject);
                              setMailBody(tpl.bodyText);
                              setSection('gmail');
                            }}
                            className="px-2 py-1 rounded bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer transition-colors"
                            title="Gmail ile E-posta Gönder"
                          >
                            <Mail className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Inline User Permission Editor Drawer */}
            {editingUser && (
              <div className="p-5 border-t border-[#98C1D9]/40 bg-[#151B26] space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-[#98C1D9] font-semibold">
                      Yetki ve Lisans Düzenleyici
                    </div>
                    <div className="text-sm font-bold text-[#F1F5F9]">
                      {editingUser.displayName} ({editingUser.email})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="p-1.5 rounded bg-[#293241] text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Rol</label>
                    <select
                      value={editingUser.role}
                      onChange={(e) => {
                        const nextRole = e.target.value as UserRole;
                        setEditingUser({
                          ...editingUser,
                          role: nextRole,
                          permissions: getDefaultPermissionsForRole(nextRole),
                        });
                      }}
                      className="w-full bg-[#1D2432] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                    >
                      {Object.entries(ROLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Paket</label>
                    <select
                      value={editingUser.plan}
                      onChange={(e) =>
                        setEditingUser({ ...editingUser, plan: e.target.value as PlanTier })
                      }
                      className="w-full bg-[#1D2432] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                    >
                      {Object.entries(PLAN_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Durum</label>
                    <select
                      value={editingUser.status}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          status: e.target.value as UserProfile['status'],
                        })
                      }
                      className="w-full bg-[#1D2432] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                    >
                      <option value="active">Aktif</option>
                      <option value="pending">Onay Bekliyor</option>
                      <option value="expired">Süresi Doldu</option>
                      <option value="suspended">Askıya Alındı</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Hızlı Süre / Demo Ata</label>
                    <div className="flex gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({
                            ...editingUser,
                            role:
                              editingUser.role === 'super_admin' || editingUser.role === 'admin'
                                ? 'starter'
                                : editingUser.role,
                            plan: 'demo',
                            status: 'active',
                            expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
                          })
                        }
                        title="15 Dakikalık Demo (2 Tarak Limitli)"
                        className="flex-1 py-2 px-1.5 rounded bg-[#EE6C4D]/20 hover:bg-[#EE6C4D]/35 border border-[#EE6C4D]/50 text-[#FFD8CC] font-mono cursor-pointer transition-colors whitespace-nowrap"
                      >
                        15dk Demo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({
                            ...editingUser,
                            role:
                              editingUser.role === 'super_admin' || editingUser.role === 'admin'
                                ? 'starter'
                                : editingUser.role,
                            plan: 'demo',
                            status: 'active',
                            expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
                          })
                        }
                        title="7 Günlük Demo Hesabı (2 Tarak Limitli)"
                        className="flex-1 py-2 px-1.5 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#98C1D9] font-mono cursor-pointer transition-colors whitespace-nowrap"
                      >
                        7g Demo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({
                            ...editingUser,
                            status: 'active',
                            expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
                          })
                        }
                        className="flex-1 py-2 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono cursor-pointer transition-colors"
                      >
                        +30g
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({
                            ...editingUser,
                            status: 'active',
                            expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
                          })
                        }
                        className="flex-1 py-2 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#F1F5F9] font-mono cursor-pointer transition-colors"
                      >
                        +1Y
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({ ...editingUser, status: 'active', expiresAt: null })
                        }
                        className="flex-1 py-2 rounded bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#E0FBFC] font-mono cursor-pointer transition-colors"
                      >
                        ∞
                      </button>
                    </div>
                  </div>
                </div>

                {editingUser.plan === 'demo' && (
                  <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-700/60 text-amber-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Demo paketi atanan hesaplarda en fazla <strong>2 tarak</strong> aktif edilebilir.
                    </span>
                  </div>
                )}

                <div>
                  <div className="text-xs text-[#A7B7CC] mb-2">Modül İzin Anahtarları</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PERMISSION_LABELS.map((perm) => {
                      const enabled = Boolean(editingUser.permissions?.[perm.key]);
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            enabled
                              ? 'bg-[#3D5A80]/35 border-[#98C1D9]/50 text-[#E0FBFC]'
                              : 'bg-[#1D2432] border-[#324056] text-[#A7B7CC]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) =>
                              setEditingUser({
                                ...editingUser,
                                permissions: {
                                  ...editingUser.permissions,
                                  [perm.key]: e.target.checked,
                                },
                              })
                            }
                            className="accent-[#98C1D9]"
                          />
                          <span>{perm.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-3.5 py-2 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-xs text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={savingUser}
                    onClick={handleSaveUserEdits}
                    className="px-4 py-2 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {savingUser ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Yetkileri Kaydet</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right 4 cols: Pre-authorized Account Invite Creator */}
          <div className="xl:col-span-4 space-y-5">
            <form
              onSubmit={handleCreateInvite}
              className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-3.5"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#F1F5F9]">
                <UserPlus className="w-4 h-4 text-[#98C1D9]" />
                <span>Yeni Hesap Davet &amp; Ön Yetkilendirme</span>
              </div>
              <p className="text-xs text-[#A7B7CC] leading-relaxed">
                Önceden yetkilendirdiğiniz e-posta adresiyle kayıt olan kullanıcı otomatik olarak seçtiğiniz rol ve paketle aktif olur.
              </p>

              <div className="space-y-2.5 text-xs">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Davet edilecek e-posta *"
                  className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Ad Soyad"
                  className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
                <input
                  type="text"
                  value={inviteCompany}
                  onChange={(e) => setInviteCompany(e.target.value)}
                  placeholder="Firma / Departman"
                  className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                    className="bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  >
                    <option value="pro">Pro Tasarımcı</option>
                    <option value="starter">Atölye Üyesi</option>
                    <option value="viewer">İzleyici</option>
                  </select>
                  <select
                    value={invitePlan}
                    onChange={(e) => {
                      const nextPlan = e.target.value as PlanTier;
                      setInvitePlan(nextPlan);
                      if (nextPlan === 'demo' && inviteDays > 30) {
                        setInviteDays(7);
                      }
                    }}
                    className="bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  >
                    <option value="demo">Demo (2 Tarak Limitli)</option>
                    <option value="pro">Profesyonel 3D</option>
                    <option value="atolye">Atölye</option>
                    <option value="kurumsal">Kurumsal</option>
                  </select>
                </div>
                <select
                  value={inviteDays}
                  onChange={(e) => setInviteDays(Number(e.target.value))}
                  className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                >
                  <option value={0.0104167}>15 Dakikalık Demo</option>
                  <option value={1}>1 Günlük Süre</option>
                  <option value={7}>7 Günlük Demo / Deneme</option>
                  <option value={30}>30 Günlük Lisans</option>
                  <option value={90}>90 Günlük Lisans</option>
                  <option value={365}>1 Yıllık Lisans</option>
                  <option value={0}>Süresiz</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={creatingInvite}
                className="w-full py-2.5 px-4 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#F1F5F9] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {creatingInvite && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Ön Yetkilendirme Kaydet</span>
              </button>
            </form>

            {/* Active Invites List */}
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-[#F1F5F9]">
                Tanımlı Hesap Davetleri ({invites.length})
              </div>
              {invites.length === 0 ? (
                <div className="text-xs text-[#7C90AA]">Henüz tanımlı davet yok.</div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-2.5 rounded-lg bg-[#151B26] border border-[#324056] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[#F1F5F9] truncate">{inv.email}</div>
                        <div className="text-[11px] text-[#A7B7CC]">
                          {ROLE_LABELS[inv.role]} · {PLAN_LABELS[inv.plan]}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const tpl = generateEmailTemplate('invite', {
                              recipientName: inv.displayName || inv.email,
                              planLabel: PLAN_LABELS[inv.plan],
                              roleLabel: ROLE_LABELS[inv.role],
                            });
                            setMailTo(inv.email);
                            setMailTemplateType('invite');
                            setMailSubject(tpl.subject);
                            setMailBody(tpl.bodyText);
                            setSection('gmail');
                          }}
                          className="p-1.5 rounded bg-[#3D5A80]/30 text-[#E0FBFC] hover:bg-[#3D5A80]/55 cursor-pointer transition-colors"
                          title="Gmail ile Davet Gönder"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adminDeleteAccountInvite(inv.id)}
                          className="p-1.5 rounded bg-rose-950/60 text-rose-300 hover:text-rose-200 cursor-pointer transition-colors"
                          title="Daveti Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION: USAGE STATISTICS & ACTIVITY HISTORY */}
      {section === 'stats' && (() => {
        const nowMs = Date.now();
        const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
        const activeUsersCount = users.filter((u) => u.status === 'active').length;
        const activeDemoCount = demoSessions.filter((d) => d.expiresAtMs > nowMs).length;
        const last24hLogs = accessLogs.filter(
          (l) => new Date(l.timestamp).getTime() >= dayAgoMs
        );

        const planOrder: PlanTier[] = ['demo', 'atolye', 'pro', 'kurumsal'];
        const planCounts: Record<PlanTier, number> = {
          demo: users.filter((u) => u.plan === 'demo').length,
          atolye: users.filter((u) => u.plan === 'atolye').length,
          pro: users.filter((u) => u.plan === 'pro').length,
          kurumsal: users.filter((u) => u.plan === 'kurumsal').length,
        };

        const roleCounts = (Object.keys(ROLE_LABELS) as UserRole[]).map((role) => ({
          role,
          label: ROLE_LABELS[role],
          count: users.filter((u) => u.role === role).length,
        }));

        const actionCounts = {
          patternSaved: accessLogs.filter((l) => l.type === 'pattern_saved').length,
          patternOpened: accessLogs.filter((l) => l.type === 'pattern_opened').length,
          patternExported: accessLogs.filter((l) => l.type === 'pattern_exported').length,
          patternEdited: accessLogs.filter((l) => l.type === 'pattern_edited').length,
          demoStarted: accessLogs.filter((l) => l.type === 'demo_started').length,
          machineSaved: accessLogs.filter((l) => l.type === 'machine_saved').length,
        };

        const filteredActivities = accessLogs.filter((l) => {
          if (
            statsActivityTypeFilter === 'patterns' &&
            !['pattern_saved', 'pattern_deleted', 'pattern_opened', 'pattern_edited', 'pattern_exported', 'pattern_imported'].includes(l.type)
          ) {
            return false;
          }
          if (
            statsActivityTypeFilter === 'auth' &&
            !['visit', 'login_success', 'login_failed', 'demo_started', 'demo_expired', 'manual_logout', 'account_registered'].includes(l.type)
          ) {
            return false;
          }
          if (
            statsActivityTypeFilter === 'admin' &&
            !['role_changed', 'subscription_approved', 'gmail_sent', 'forced_logout', 'machine_saved'].includes(l.type)
          ) {
            return false;
          }
          const q = statsActivitySearch.trim().toLowerCase();
          if (!q) return true;
          return (
            (l.actionTitle || '').toLowerCase().includes(q) ||
            (l.details || '').toLowerCase().includes(q) ||
            (l.patternTitle || '').toLowerCase().includes(q) ||
            (l.tabName || '').toLowerCase().includes(q) ||
            (l.location?.displayLocation || '').toLowerCase().includes(q)
          );
        });

        return (
          <div className="space-y-4">
            {/* Top 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4">
                <div className="text-[#7C90AA]">Aktif / Toplam Hesap</div>
                <div className="text-2xl font-mono font-bold text-[#E0FBFC] mt-1 tabular-nums">
                  {activeUsersCount} / {users.length}
                </div>
                <div className="text-[11px] text-emerald-300 mt-1">
                  %{users.length > 0 ? Math.round((activeUsersCount / users.length) * 100) : 0} aktif oran
                </div>
              </div>
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4">
                <div className="text-[#7C90AA]">Demo Oturumları</div>
                <div className="text-2xl font-mono font-bold text-[#EE6C4D] mt-1 tabular-nums">
                  {activeDemoCount} aktif
                </div>
                <div className="text-[11px] text-[#A7B7CC] mt-1 tabular-nums">
                  Toplam {demoSessions.length} demo başlatıldı
                </div>
              </div>
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4">
                <div className="text-[#7C90AA]">Son 24 Saat Aktivite</div>
                <div className="text-2xl font-mono font-bold text-[#98C1D9] mt-1 tabular-nums">
                  {last24hLogs.length}
                </div>
                <div className="text-[11px] text-[#A7B7CC] mt-1 tabular-nums">
                  Son {accessLogs.length} kayıt içinde
                </div>
              </div>
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4">
                <div className="text-[#7C90AA]">Desen &amp; Dışa Aktarım</div>
                <div className="text-2xl font-mono font-bold text-[#F1F5F9] mt-1 tabular-nums">
                  {actionCounts.patternSaved + actionCounts.patternExported}
                </div>
                <div className="text-[11px] text-[#A7B7CC] mt-1 tabular-nums">
                  {actionCounts.patternSaved} kayıt · {actionCounts.patternExported} çıktı
                </div>
              </div>
            </div>

            {/* Distributions Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#F1F5F9]">Paket Dağılımı</h3>
                <div className="space-y-2.5">
                  {planOrder.map((pId) => {
                    const count = planCounts[pId];
                    const pct = users.length > 0 ? Math.round((count / users.length) * 100) : 0;
                    return (
                      <div key={pId} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[#CBD5E1] font-medium">{PLAN_LABELS[pId]}</span>
                          <span className="font-mono text-[#E0FBFC] tabular-nums">
                            {count} (%{pct})
                          </span>
                        </div>
                        <div className="h-2 bg-[#151B26] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#98C1D9] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#F1F5F9]">Rol Dağılımı</h3>
                <div className="space-y-2">
                  {roleCounts.map((r) => (
                    <div
                      key={r.role}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#151B26] border border-[#253042]"
                    >
                      <span className="text-[#CBD5E1]">{r.label}</span>
                      <span className="font-mono font-bold text-[#E0FBFC] tabular-nums">
                        {r.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#F1F5F9]">Modül İşlem Özeti</h3>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Desen Kaydetme', val: actionCounts.patternSaved },
                    { label: 'Desen Açma', val: actionCounts.patternOpened },
                    { label: 'Desen Düzenleme', val: actionCounts.patternEdited },
                    { label: 'PDF / Çıktı', val: actionCounts.patternExported },
                    { label: 'Makine Profili', val: actionCounts.machineSaved },
                    { label: 'Demo Başlatma', val: actionCounts.demoStarted },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-2.5 rounded-lg bg-[#151B26] border border-[#253042]"
                    >
                      <div className="text-[11px] text-[#7C90AA]">{item.label}</div>
                      <div className="text-base font-mono font-bold text-[#F1F5F9] tabular-nums mt-0.5">
                        {item.val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Activity History Feed */}
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#253042] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#F1F5F9]">
                    Sistem Aktivite Geçmişi ({filteredActivities.length})
                  </h3>
                  <p className="text-[11px] text-[#7C90AA]">
                    Desen, makine, demo ve yetki işlemlerinin zaman sıralı kaydı
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(
                    [
                      ['all', 'Tümü'],
                      ['patterns', 'Desenler'],
                      ['auth', 'Giriş & Demo'],
                      ['admin', 'Yönetim & Makine'],
                    ] as const
                  ).map(([tId, lbl]) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setStatsActivityTypeFilter(tId)}
                      className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer transition-colors ${
                        statsActivityTypeFilter === tId
                          ? 'bg-[#3D5A80] border-[#98C1D9]/50 text-[#E0FBFC]'
                          : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={statsActivitySearch}
                      onChange={(e) => setStatsActivitySearch(e.target.value)}
                      placeholder="İşlem, desen veya konum ara..."
                      className="h-7.5 w-52 bg-[#151B26] border border-[#324056] rounded-lg pl-8 pr-2.5 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setKvkkMaskEnabled((v) => !v)}
                    aria-pressed={kvkkMaskEnabled}
                    className={`h-7.5 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      kvkkMaskEnabled
                        ? 'bg-[#3D5A80]/70 border-[#98C1D9]/60 text-[#E0FBFC]'
                        : 'bg-[#151B26] hover:bg-[#293241] border-amber-700/70 text-amber-200'
                    }`}
                  >
                    {kvkkMaskEnabled ? (
                      <EyeOff className="w-3.5 h-3.5 text-[#98C1D9]" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>KVKK: IP &amp; Konum Maskele ({kvkkMaskEnabled ? 'Açık' : 'Kapalı'})</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#151B26] border-b border-[#324056] text-[#A7B7CC]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Zaman</th>
                      <th className="py-2.5 px-3 font-semibold">İşlem</th>
                      <th className="py-2.5 px-3 font-semibold">Modül / Desen</th>
                      <th className="py-2.5 px-3 font-semibold">Detay</th>
                      <th className="py-2.5 px-3 font-semibold">Cihaz / Konum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#253042]">
                    {filteredActivities.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#7C90AA]">
                          Eşleşen aktivite kaydı bulunmuyor.
                        </td>
                      </tr>
                    ) : (
                      filteredActivities.slice(0, 100).map((log) => (
                        <tr key={log.id} className="hover:bg-[#293241]/45">
                          <td className="py-2 px-3 font-mono text-[11px] text-[#98C1D9] whitespace-nowrap tabular-nums">
                            {new Date(log.timestamp).toLocaleString('tr-TR')}
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#F1F5F9]">
                            {log.actionTitle || log.type}
                          </td>
                          <td className="py-2 px-3 text-[#E0FBFC]">
                            {log.patternTitle ? (
                              <span className="font-mono">{log.patternTitle}</span>
                            ) : (
                              <span className="text-[#7C90AA]">{log.tabName || '-'}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-[#A7B7CC] max-w-xs truncate" title={log.details}>
                            {log.details || '-'}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-[#7C90AA] whitespace-nowrap">
                            {log.device?.deviceModel || log.device?.os} ·{' '}
                            {kvkkMaskEnabled
                              ? log.location?.country
                                ? `***, ${log.location.country} (KVKK)`
                                : 'Konum Maskeli (KVKK)'
                              : log.location?.city || '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SECTION 2: SUPPORT TICKETS & SUPER ADMIN REPLIES */}
      {section === 'support' && (
        !isSuperAdminAccount ? (
          <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-8 max-w-xl mx-auto text-center space-y-2 text-xs">
            <ShieldCheck className="w-8 h-8 text-[#98C1D9] mx-auto" />
            <div className="text-sm font-bold text-[#F1F5F9]">Süper Yönetici Yetkisi Gerekli</div>
            <p className="text-[#A7B7CC]">
              Gelen destek ve iletişim mesajlarını görüntüleme ve yanıtlama yetkisi yalnızca süper yönetici hesabına (msafakkus@gmail.com) tanımlıdır.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Ticket List */}
            <div className="xl:col-span-5 bg-[#1D2432] border border-[#324056] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#253042] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                    <LifeBuoy className="w-4 h-4 text-[#98C1D9]" />
                    <span>Gelen Destek Mesajları ({supportTickets.length})</span>
                  </h2>
                  {openSupportCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-[#EE6C4D]/20 border border-[#EE6C4D]/50 text-[#FFD8CC] font-mono text-[11px] font-semibold">
                      {openSupportCount} Açık
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7C90AA] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={supportSearch}
                    onChange={(e) => setSupportSearch(e.target.value)}
                    placeholder="Konu, ad, e-posta veya firma ara..."
                    className="w-full bg-[#151B26] border border-[#324056] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['all', 'Tümü'],
                      ['open', 'Yanıt Bekliyor'],
                      ['answered', 'Yanıtlandı'],
                      ['closed', 'Çözüldü'],
                    ] as const
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSupportFilter(st)}
                      className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer transition-colors ${
                        supportFilter === st
                          ? 'bg-[#3D5A80] border-[#98C1D9]/40 text-[#E0FBFC]'
                          : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#253042] max-h-[540px] overflow-y-auto">
                {filteredSupportTickets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#7C90AA]">
                    Seçili filtrede destek mesajı bulunmuyor.
                  </div>
                ) : (
                  filteredSupportTickets.map((t) => {
                    const selected = activeTicket?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedTicketId(t.id);
                          setReplyDraft('');
                        }}
                        className={`w-full text-left p-3.5 space-y-1.5 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#293241] border-l-2 border-[#EE6C4D]'
                            : 'hover:bg-[#293241]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-bold text-[#F1F5F9] line-clamp-1">{t.subject}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0 border ${
                              t.status === 'open'
                                ? 'bg-amber-950/70 text-amber-300 border-amber-700/70'
                                : t.status === 'answered'
                                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70'
                                : 'bg-[#151B26] text-[#A7B7CC] border-[#324056]'
                            }`}
                          >
                            {SUPPORT_STATUS_LABELS[t.status]}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#98C1D9] flex items-center justify-between gap-2">
                          <span className="truncate">
                            {t.name} ({t.email})
                          </span>
                          <span className="font-mono text-[#7C90AA] shrink-0">
                            {t.source === 'landing' ? 'Ana Sayfa' : t.source === 'settings' ? 'Ayarlar' : 'Portal'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#A7B7CC] line-clamp-2">{t.message}</p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Ticket Detail & Super Admin Reply */}
            <div className="xl:col-span-7 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
              {!activeTicket ? (
                <div className="py-16 text-center text-xs text-[#7C90AA]">
                  Detaylarını görmek ve yanıtlamak için soldan bir destek mesajı seçin.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#253042]">
                    <div>
                      <div className="text-[11px] font-mono text-[#98C1D9] font-semibold">
                        {SUPPORT_CATEGORY_LABELS[activeTicket.category]} ·{' '}
                        {new Date(activeTicket.createdAt).toLocaleString('tr-TR')}
                      </div>
                      <h3 className="text-base font-bold text-[#F1F5F9] mt-1">
                        {activeTicket.subject}
                      </h3>
                      <div className="text-xs text-[#A7B7CC] mt-1">
                        Gönderen: <strong className="text-[#F1F5F9]">{activeTicket.name}</strong> ·{' '}
                        <span className="font-mono text-[#E0FBFC]">{activeTicket.email}</span>
                        {activeTicket.company ? ` · ${activeTicket.company}` : ''}
                        {activeTicket.phone ? ` · ${activeTicket.phone}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={activeTicket.status}
                        onChange={(e) =>
                          updateSupportTicketStatus(
                            activeTicket.id,
                            e.target.value as SupportTicketStatus
                          ).then(() => showToast('Talep durumu güncellendi.'))
                        }
                        className="h-8 bg-[#151B26] border border-[#324056] rounded-lg px-2.5 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                      >
                        <option value="open">Yanıt Bekliyor</option>
                        <option value="answered">Yanıtlandı</option>
                        <option value="closed">Çözüldü / Kapatıldı</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setMailTo(activeTicket.email);
                          setMailTemplateType('custom');
                          setMailSubject(`Ynt: ${activeTicket.subject}`);
                          setMailBody(
                            `Merhaba ${activeTicket.name},\n\n"${activeTicket.subject}" konulu talebiniz için yanıtımız:\n\n${replyDraft || activeTicket.adminReply || ''}\n\nSaygılarımızla,\nWARPKNITT Yönetimi`
                          );
                          setSection('gmail');
                        }}
                        className="h-8 px-2.5 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-xs text-[#98C1D9] hover:text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer"
                        title="Gmail ile de e-posta gönder"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Gmail</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          deleteSupportTicket(activeTicket.id).then(() => {
                            setSelectedTicketId(null);
                            showToast('Destek kaydı silindi.');
                          })
                        }
                        className="w-8 h-8 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-800/70 text-rose-300 flex items-center justify-center cursor-pointer"
                        title="Talebi Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Original User Message */}
                  <div className="p-4 rounded-xl bg-[#151B26] border border-[#324056] space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#98C1D9]">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Kullanıcı Mesajı</span>
                    </div>
                    <p className="text-[#F1F5F9] whitespace-pre-wrap leading-relaxed">
                      {activeTicket.message}
                    </p>
                  </div>

                  {/* Replies Thread */}
                  {Array.isArray(activeTicket.replies) && activeTicket.replies.length > 0 && (
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {activeTicket.replies.map((rep) => (
                        <div
                          key={rep.id}
                          className="p-3.5 rounded-xl bg-[#293241] border border-[#3D5A80]/70 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#E0FBFC]">
                              {rep.senderName} ({rep.senderEmail})
                            </span>
                            <span className="font-mono text-[#7C90AA]">
                              {new Date(rep.createdAt).toLocaleString('tr-TR')}
                            </span>
                          </div>
                          <p className="text-[#F1F5F9] whitespace-pre-wrap leading-relaxed">
                            {rep.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Super Admin Reply Composer */}
                  <div className="pt-2 border-t border-[#253042] space-y-3">
                    <label className="block text-xs font-semibold text-[#A7B7CC]">
                      Süper Yönetici Yanıtı Yaz
                    </label>
                    <textarea
                      rows={4}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Kullanıcıya doğrudan hesap içi destek yanıtı yazın..."
                      className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-3 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none resize-none"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={sendingReply}
                        onClick={() => handleSendSupportReply('closed')}
                        className="h-9 px-3.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-xs font-semibold text-[#E0FBFC] cursor-pointer transition-colors"
                      >
                        Yanıtla ve Çözüldü İşaretle
                      </button>
                      <button
                        type="button"
                        disabled={sendingReply}
                        onClick={() => handleSendSupportReply('answered')}
                        className="h-9 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {sendingReply ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Yanıtı Gönder</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      )}

      {/* SECTION 3: GMAIL MAIL INFRASTRUCTURE CENTER */}
      {section === 'gmail' && (
        <div className="space-y-5">
          {!gmailToken ? (
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-8 max-w-2xl mx-auto text-center space-y-5">
              <div className="w-12 h-12 rounded-xl bg-[#3D5A80]/40 border border-[#98C1D9]/40 flex items-center justify-center mx-auto text-[#E0FBFC]">
                <Mail className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-[#F1F5F9]">
                  Yönetici Gmail Mail Altyapısını Bağlayın
                </h2>
                <p className="text-sm text-[#A7B7CC] leading-relaxed">
                  Google hesabınızla Gmail bağlantısını kurduğunuzda; yeni hesap davetlerini, üyelik/havale aktivasyon onaylarını ve güvenlik uyarılarını doğrudan kurumsal Gmail adresinizden gönderebilir ve gelen destek/ödeme mesajlarını buradan görüntüleyebilirsiniz.
                </p>
                <p className="text-xs text-[#7C90AA]">
                  Güvenlik: Erişim belirteci tarayıcı diski veya çerezlere asla yazılmaz, yalnızca bu oturumun belleğinde tutulur ve her gönderim öncesi sizden açık onay istenir.
                </p>
              </div>
              {gmailError && (
                <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs text-left">
                  {gmailError}
                </div>
              )}
              <button
                type="button"
                disabled={connectingGmail}
                onClick={handleConnectGmail}
                className="mx-auto h-11 px-6 rounded-lg bg-white hover:bg-slate-100 text-[#1f1f1f] font-semibold text-sm flex items-center justify-center gap-3 cursor-pointer transition-colors"
              >
                {connectingGmail ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#3D5A80]" />
                ) : (
                  <svg viewBox="0 0 48 48" className="w-5 h-5 block" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>Google ile Gmail Bağlantısını Kur</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Composer */}
              <div className="xl:col-span-6 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#253042]">
                  <div>
                    <div className="text-xs font-mono text-emerald-300 font-semibold">
                      Bağlı Gmail: {gmailEmail || currentProfile.email}
                    </div>
                    <h2 className="text-sm font-bold text-[#F1F5F9] mt-0.5">
                      Güvenli Yönetici E-postası Gönder
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleConnectGmail}
                    className="text-xs text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    Hesabı Yenile
                  </button>
                </div>

                {/* Quick Templates */}
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      ['invite', 'Hesap Daveti'],
                      ['activation', 'Üyelik Aktivasyonu'],
                      ['role_update', 'Yetki Güncelleme'],
                      ['security_alert', 'Güvenlik Uyarısı'],
                      ['custom', 'Özel Mesaj'],
                    ] as const
                  ).map(([tId, label]) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => applyTemplate(tId)}
                      className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors ${
                        mailTemplateType === tId
                          ? 'bg-[#3D5A80] border-[#98C1D9]/40 text-[#E0FBFC]'
                          : 'bg-[#151B26] border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Alıcı E-posta *</label>
                    <input
                      type="email"
                      value={mailTo}
                      onChange={(e) => setMailTo(e.target.value)}
                      list="admin-user-emails"
                      placeholder="ornek@firma.com"
                      className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                    />
                    <datalist id="admin-user-emails">
                      {users.map((u) => (
                        <option key={u.uid} value={u.email}>
                          {u.displayName}
                        </option>
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Konu *</label>
                    <input
                      type="text"
                      value={mailSubject}
                      onChange={(e) => setMailSubject(e.target.value)}
                      placeholder="E-posta konusu"
                      className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                    />
                  </div>

                  <div>
                    <label className="block text-[#A7B7CC] mb-1">Mesaj İçeriği *</label>
                    <textarea
                      rows={8}
                      value={mailBody}
                      onChange={(e) => setMailBody(e.target.value)}
                      placeholder="E-posta metni..."
                      className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                    />
                  </div>
                </div>

                {gmailError && (
                  <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs">
                    {gmailError}
                  </div>
                )}
                {gmailNotice && (
                  <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs">
                    {gmailNotice}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (!mailTo.trim() || !mailSubject.trim() || !mailBody.trim()) {
                      setGmailError('Alıcı, konu ve mesaj içeriği boş bırakılamaz.');
                      return;
                    }
                    setGmailError(null);
                    setConfirmSendOpen(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Önizle ve Gmail ile Gönder</span>
                </button>
              </div>

              {/* Right: Live Gmail Inbox + Audit Mail Logs */}
              <div className="xl:col-span-6 space-y-5">
                <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#F1F5F9]">Canlı Gmail Mesajları</h3>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={gmailSearch}
                        onChange={(e) => setGmailSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') loadGmailMessages(gmailToken, gmailSearch);
                        }}
                        placeholder="Gmail'de ara..."
                        className="bg-[#151B26] border border-[#324056] rounded-lg px-2.5 py-1 text-xs text-[#F1F5F9] placeholder:text-[#7C90AA] w-44 focus:outline-none focus:border-[#98C1D9]"
                      />
                      <button
                        type="button"
                        onClick={() => loadGmailMessages(gmailToken, gmailSearch)}
                        disabled={loadingGmailInbox}
                        className="p-1.5 rounded-lg bg-[#151B26] border border-[#324056] text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${loadingGmailInbox ? 'animate-spin' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  {loadingGmailInbox ? (
                    <div className="space-y-2 py-4">
                      {[1, 2, 3].map((n) => (
                        <div
                          key={n}
                          className="h-14 rounded-lg bg-[#293241]/70 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : gmailMessages.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#A7B7CC]">
                      Henüz listelenen Gmail mesajı yok. Yenile düğmesiyle son iletileri getirebilirsiniz.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {gmailMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className="p-3 rounded-lg bg-[#151B26] border border-[#324056] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#F1F5F9] truncate">{msg.subject}</span>
                            <span className="text-[10px] font-mono text-[#7C90AA] shrink-0">
                              {msg.date.slice(0, 22)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#98C1D9] truncate">{msg.from}</div>
                          <div className="text-[11px] text-[#A7B7CC] line-clamp-2">{msg.snippet}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sent Mail Audit Log */}
                <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#F1F5F9]">
                    Sistemden Gönderilen E-posta Günlüğü ({mailLogs.length})
                  </h3>
                  {mailLogs.length === 0 ? (
                    <div className="text-xs text-[#7C90AA]">Henüz gönderim kaydı bulunmuyor.</div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {mailLogs.map((ml) => (
                        <div
                          key={ml.id}
                          className="p-2.5 rounded-lg bg-[#151B26] border border-[#324056] text-xs flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F1F5F9] truncate">{ml.subject}</div>
                            <div className="font-mono text-[11px] text-[#98C1D9] truncate">
                              Alıcı: {ml.to}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-[#7C90AA] shrink-0 tabular-nums">
                            {new Date(ml.sentAt).toLocaleString('tr-TR')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Mandatory Confirmation Modal before calling Gmail API send */}
          {confirmSendOpen && (
            <div className="fixed inset-0 z-50 bg-[#10151F]/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-[#1D2432] border border-[#324056] rounded-xl p-6 space-y-4 shadow-2xl">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-base font-bold text-[#F1F5F9]">
                      Gmail Gönderimini Onaylayın
                    </h3>
                    <p className="text-xs text-[#A7B7CC] mt-1">
                      Aşağıdaki e-posta <span className="font-mono text-[#E0FBFC]">{gmailEmail}</span> hesabınız üzerinden alıcıya doğrudan gönderilecektir.
                    </p>
                  </div>
                </div>

                <div className="bg-[#151B26] border border-[#324056] rounded-lg p-3.5 text-xs space-y-1.5">
                  <div>
                    <span className="text-[#7C90AA]">Alıcı: </span>
                    <span className="font-mono text-[#F1F5F9]">{mailTo}</span>
                  </div>
                  <div>
                    <span className="text-[#7C90AA]">Konu: </span>
                    <span className="font-semibold text-[#F1F5F9]">{mailSubject}</span>
                  </div>
                  <div className="pt-2 border-t border-[#253042] text-[#A7B7CC] whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {mailBody}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSendOpen(false)}
                    disabled={sendingMail}
                    className="px-4 py-2 rounded-lg bg-[#151B26] border border-[#324056] text-xs text-[#A7B7CC] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    İptal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmAndSendGmail}
                    disabled={sendingMail}
                    className="px-4 py-2 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    {sendingMail ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Onayla ve Gönder</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: SUBSCRIPTION REQUESTS & LIVE PRICING EDITOR */}
      {section === 'billing' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Requests Queue */}
          <div className="xl:col-span-7 bg-[#1D2432] border border-[#324056] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#253042]">
              <h2 className="text-sm font-bold text-[#F1F5F9]">
                Havale / EFT ve Üyelik Aktivasyon Talepleri ({requests.length})
              </h2>
            </div>
            <div className="divide-y divide-[#253042]">
              {requests.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#A7B7CC]">
                  Henüz ödeme / aktivasyon talebi bulunmuyor.
                </div>
              ) : (
                requests.map((req) => (
                  <div key={req.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#F1F5F9]">
                          {req.fullName}{' '}
                          <span className="font-mono font-normal text-[#98C1D9]">({req.email})</span>
                        </div>
                        <div className="text-[#A7B7CC] mt-0.5">
                          {req.company || 'Bireysel'} · {req.phone || 'Telefon yok'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-[#F1F5F9] tabular-nums">
                          {PLAN_LABELS[req.plan]} · {req.amountTry.toLocaleString('tr-TR')} ₺
                        </div>
                        <div className="text-[11px] text-[#A7B7CC] tabular-nums">
                          {req.billingCycle === 'yearly' ? 'Yıllık' : 'Aylık'} ·{' '}
                          {new Date(req.createdAt).toLocaleString('tr-TR')}
                        </div>
                      </div>
                    </div>

                    {req.referenceNote && (
                      <div className="p-2.5 rounded bg-[#151B26] border border-[#324056] text-[#A7B7CC]">
                        Not / Dekont: {req.referenceNote}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                          req.status === 'approved'
                            ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800'
                            : req.status === 'rejected'
                            ? 'bg-rose-950/70 text-rose-300 border border-rose-800'
                            : 'bg-amber-950/70 text-amber-300 border border-amber-800'
                        }`}
                      >
                        {req.status === 'approved'
                          ? 'Onaylandı'
                          : req.status === 'rejected'
                          ? 'Reddedildi'
                          : 'Onay Bekliyor'}
                      </span>

                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleProcessRequest(req, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Onayla ve Aktifleştir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessRequest(req, 'rejected')}
                            className="px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-200 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reddet</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pricing & Bank Settings Editor */}
          <div className="xl:col-span-5 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#F1F5F9]">
              Paket Fiyatları ve Banka / IBAN Ayarları
            </h2>

            <div className="space-y-3 text-xs">
              {catalogDraft.tiers.map((tier, idx) => (
                <div
                  key={tier.id}
                  className="p-3 rounded-lg bg-[#151B26] border border-[#324056] space-y-2"
                >
                  <div className="font-bold text-[#F1F5F9]">{tier.name}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#A7B7CC] mb-1">Aylık (₺)</label>
                      <NumericInput
                        value={tier.monthlyPriceTry}
                        min={0}
                        max={1000000}
                        integer
                        fallbackValue={0}
                        onChange={(val) => {
                          const next = [...catalogDraft.tiers];
                          next[idx] = { ...tier, monthlyPriceTry: val };
                          setCatalogDraft({ ...catalogDraft, tiers: next });
                        }}
                        ariaLabel={`${tier.name} Aylık Fiyat`}
                        className="w-full bg-[#1D2432] border border-[#324056] rounded px-2.5 py-1.5 text-[#F1F5F9] font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A7B7CC] mb-1">Yıllık (₺)</label>
                      <NumericInput
                        value={tier.yearlyPriceTry}
                        min={0}
                        max={10000000}
                        integer
                        fallbackValue={0}
                        onChange={(val) => {
                          const next = [...catalogDraft.tiers];
                          next[idx] = { ...tier, yearlyPriceTry: val };
                          setCatalogDraft({ ...catalogDraft, tiers: next });
                        }}
                        ariaLabel={`${tier.name} Yıllık Fiyat`}
                        className="w-full bg-[#1D2432] border border-[#324056] rounded px-2.5 py-1.5 text-[#F1F5F9] font-mono tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              ))}

              <div className="pt-2 border-t border-[#253042] space-y-2">
                <div>
                  <label className="block text-[#A7B7CC] mb-1">Banka Adı</label>
                  <input
                    type="text"
                    value={catalogDraft.bankName}
                    onChange={(e) =>
                      setCatalogDraft({ ...catalogDraft, bankName: e.target.value })
                    }
                    className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-[#A7B7CC] mb-1">Hesap Sahibi</label>
                  <input
                    type="text"
                    value={catalogDraft.accountHolder}
                    onChange={(e) =>
                      setCatalogDraft({ ...catalogDraft, accountHolder: e.target.value })
                    }
                    className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#F1F5F9] focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
                <div>
                  <label className="block text-[#A7B7CC] mb-1">IBAN</label>
                  <input
                    type="text"
                    value={catalogDraft.iban}
                    onChange={(e) => setCatalogDraft({ ...catalogDraft, iban: e.target.value })}
                    className="w-full bg-[#151B26] border border-[#324056] rounded-lg px-3 py-2 text-[#E0FBFC] font-mono focus:outline-none focus:border-[#98C1D9]"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingCatalog}
              onClick={handleSavePricing}
              className="w-full py-2.5 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#E05A3B] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {savingCatalog ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Fiyat ve IBAN Bilgilerini Yayınla</span>
            </button>
          </div>
        </div>
      )}

      {/* SECTION: SITE BRANDING, LOGO, FAVICON & SEARCH CONSOLE SEO */}
      {section === 'branding' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left 6 cols: Marka Adı, Logo & Sekme İkonu */}
          <div className="xl:col-span-6 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#253042]">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#98C1D9]" />
                  <span>Marka Kimliği, Logo &amp; Site İkonu</span>
                </h2>
                <p className="text-xs text-[#A7B7CC] mt-0.5">
                  Sol CAD çubuğu, ana portal üst menüsü ve tarayıcı sekmesi ikonu (favicon) buradan yönetilir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSiteConfigDraft({ ...DEFAULT_SITE_CONFIG })}
                className="h-8 px-2.5 rounded-lg bg-[#151B26] hover:bg-[#293241] border border-[#324056] text-xs font-semibold text-[#A7B7CC] hover:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Varsayılana Dön</span>
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[#A7B7CC] font-semibold mb-1">Marka / Platform Adı</label>
                <input
                  type="text"
                  maxLength={80}
                  value={siteConfigDraft.brandName}
                  onChange={(e) =>
                    setSiteConfigDraft((prev) => ({ ...prev, brandName: e.target.value }))
                  }
                  placeholder="WARPKNITT"
                  className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] font-semibold focus:outline-none"
                />
              </div>

              {/* Site Logo */}
              <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#253042] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#F1F5F9]">Ana Logo (Portal &amp; Sol Menü)</div>
                    <div className="text-[11px] text-[#7C90AA]">PNG, SVG veya WebP yükleyin ya da görsel URL yapıştırın</div>
                  </div>
                  <div className="w-11 h-11 rounded-lg bg-[#293241] border border-[#324056] flex items-center justify-center overflow-hidden shrink-0">
                    {siteConfigDraft.logoUrl ? (
                      <img
                        src={siteConfigDraft.logoUrl}
                        alt="Logo Önizleme"
                        className="w-9 h-9 object-contain"
                      />
                    ) : (
                      <span className="font-mono text-xs font-bold text-[#98C1D9]">
                        {(siteConfigDraft.brandName || 'WK').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="h-8 px-3 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    {uploadingImageField === 'logoUrl' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Logo Yükle</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        handleBrandImageUpload(e.target.files?.[0], 'logoUrl');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {siteConfigDraft.logoUrl && (
                    <button
                      type="button"
                      onClick={() => setSiteConfigDraft((prev) => ({ ...prev, logoUrl: '' }))}
                      className="h-8 px-2.5 rounded-lg bg-[#293241] hover:bg-rose-950/60 border border-[#324056] text-[#A7B7CC] hover:text-rose-300 font-semibold cursor-pointer"
                    >
                      Logoyu Kaldır
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={siteConfigDraft.logoUrl}
                  onChange={(e) =>
                    setSiteConfigDraft((prev) => ({ ...prev, logoUrl: e.target.value }))
                  }
                  placeholder="https://... veya yüklenen veri URL'si"
                  className="w-full h-8 bg-[#10151F] border border-[#324056] rounded-lg px-2.5 font-mono text-[11px] text-[#A7B7CC] focus:outline-none focus:border-[#98C1D9]"
                />
              </div>

              {/* Favicon / Site Icon */}
              <div className="p-3.5 rounded-xl bg-[#151B26] border border-[#253042] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#F1F5F9]">Sekme İkonu (Favicon)</div>
                    <div className="text-[11px] text-[#7C90AA]">Tarayıcı sekmesi, Google &amp; Yandex arama sonuçlarında görünür</div>
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-[#293241] border border-[#324056] flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src={siteConfigDraft.faviconUrl || './favicon.svg'}
                      alt="Favicon Önizleme"
                      className="w-7 h-7 object-contain"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="h-8 px-3 rounded-lg bg-[#3D5A80] hover:bg-[#496B96] text-[#E0FBFC] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    {uploadingImageField === 'faviconUrl' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>İkon Yükle</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
                      className="hidden"
                      onChange={(e) => {
                        handleBrandImageUpload(e.target.files?.[0], 'faviconUrl');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {siteConfigDraft.faviconUrl && (
                    <button
                      type="button"
                      onClick={() => setSiteConfigDraft((prev) => ({ ...prev, faviconUrl: '' }))}
                      className="h-8 px-2.5 rounded-lg bg-[#293241] hover:bg-rose-950/60 border border-[#324056] text-[#A7B7CC] hover:text-rose-300 font-semibold cursor-pointer"
                    >
                      Varsayılan SVG
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={siteConfigDraft.faviconUrl}
                  onChange={(e) =>
                    setSiteConfigDraft((prev) => ({ ...prev, faviconUrl: e.target.value }))
                  }
                  placeholder="./favicon.svg veya özel ikon URL'si"
                  className="w-full h-8 bg-[#10151F] border border-[#324056] rounded-lg px-2.5 font-mono text-[11px] text-[#A7B7CC] focus:outline-none focus:border-[#98C1D9]"
                />
              </div>
            </div>
          </div>

          {/* Right 6 cols: Google / Yandex / Bing Search Console & SEO Meta */}
          <div className="xl:col-span-6 bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-[#253042]">
              <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#EE6C4D]" />
                <span>Arama Motorları (SEO) &amp; Doğrulama Kodları</span>
              </h2>
              <p className="text-xs text-[#A7B7CC] mt-0.5">
                Google Search Console, Yandex Webmaster ve Bing Webmaster Tools HTML etiket doğrulama kodlarını doğrudan girin (tam meta etiketi yapıştırırsanız kod otomatik ayıklanır).
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#A7B7CC] font-semibold mb-1">
                  SEO Sayfa Başlığı (&lt;title&gt;)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={siteConfigDraft.seoTitle}
                  onChange={(e) =>
                    setSiteConfigDraft((prev) => ({ ...prev, seoTitle: e.target.value }))
                  }
                  className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 text-[#F1F5F9] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[#A7B7CC] font-semibold mb-1">
                  SEO Açıklaması (&lt;meta name=&quot;description&quot;&gt;)
                </label>
                <textarea
                  rows={3}
                  maxLength={320}
                  value={siteConfigDraft.seoDescription}
                  onChange={(e) =>
                    setSiteConfigDraft((prev) => ({ ...prev, seoDescription: e.target.value }))
                  }
                  className="w-full bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg p-2.5 text-[#F1F5F9] focus:outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1">
                <div>
                  <label className="block text-[#E0FBFC] font-semibold mb-1">
                    Google Search Console (google-site-verification)
                  </label>
                  <input
                    type="text"
                    value={siteConfigDraft.googleVerification}
                    onChange={(e) =>
                      setSiteConfigDraft((prev) => ({
                        ...prev,
                        googleVerification: extractMetaContentToken(e.target.value),
                      }))
                    }
                    placeholder='Örn. xYz123... veya <meta name="google-site-verification" content="..." />'
                    className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 font-mono text-xs text-[#E0FBFC] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[#E0FBFC] font-semibold mb-1">
                    Yandex Webmaster (yandex-verification)
                  </label>
                  <input
                    type="text"
                    value={siteConfigDraft.yandexVerification}
                    onChange={(e) =>
                      setSiteConfigDraft((prev) => ({
                        ...prev,
                        yandexVerification: extractMetaContentToken(e.target.value),
                      }))
                    }
                    placeholder='Örn. 7a8b9c... veya <meta name="yandex-verification" content="..." />'
                    className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 font-mono text-xs text-[#E0FBFC] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[#E0FBFC] font-semibold mb-1">
                    Bing Webmaster Tools (msvalidate.01)
                  </label>
                  <input
                    type="text"
                    value={siteConfigDraft.bingVerification}
                    onChange={(e) =>
                      setSiteConfigDraft((prev) => ({
                        ...prev,
                        bingVerification: extractMetaContentToken(e.target.value),
                      }))
                    }
                    placeholder='Örn. A1B2C3... veya <meta name="msvalidate.01" content="..." />'
                    className="w-full h-9 bg-[#151B26] border border-[#324056] focus:border-[#98C1D9] rounded-lg px-3 font-mono text-xs text-[#E0FBFC] placeholder:text-[#7C90AA] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={savingSiteConfig}
                onClick={handleSaveSiteConfig}
                className="w-full h-10 px-4 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {savingSiteConfig ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Marka, Logo &amp; SEO Ayarlarını Yayınla</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: 15-MINUTE DEMO TRACKING & FULL ACCESS LOGS */}
      {section === 'logs' && (
        <div className="space-y-5">
          <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#EE6C4D]" />
                <span>15 Dakikalık Demo Oturumları ({demoSessions.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => setKvkkMaskEnabled((v) => !v)}
                aria-pressed={kvkkMaskEnabled}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  kvkkMaskEnabled
                    ? 'bg-[#3D5A80]/70 border-[#98C1D9]/60 text-[#E0FBFC]'
                    : 'bg-[#151B26] hover:bg-[#293241] border-amber-700/70 text-amber-200'
                }`}
                title="KVKK uyumu için canlı izleme loglarında IP adreslerini, şehir/koordinat konumlarını ve istemci kimliklerini maskeleyin"
              >
                {kvkkMaskEnabled ? (
                  <EyeOff className="w-3.5 h-3.5 text-[#98C1D9]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>KVKK: IP &amp; Konum Maskele ({kvkkMaskEnabled ? 'Açık' : 'Kapalı'})</span>
              </button>
            </div>
            {demoSessions.length === 0 ? (
              <div className="text-xs text-[#7C90AA]">Henüz başlatılmış demo oturumu yok.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {demoSessions.slice(0, 9).map((ds) => {
                  const expired = Date.now() >= ds.expiresAtMs;
                  const remSec = Math.max(0, Math.floor((ds.expiresAtMs - Date.now()) / 1000));
                  const maskedClientId =
                    kvkkMaskEnabled && ds.clientId.length > 8
                      ? `${ds.clientId.slice(0, 6)}***${ds.clientId.slice(-2)}`
                      : ds.clientId;
                  return (
                    <div
                      key={ds.clientId}
                      className="p-3 rounded-lg bg-[#151B26] border border-[#324056] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#F1F5F9] truncate">{maskedClientId}</span>
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            expired ? 'text-[#7C90AA]' : 'text-[#EE6C4D]'
                          }`}
                        >
                          {expired
                            ? 'Süre Doldu'
                            : `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#A7B7CC] truncate">
                        Donanım: {ds.gpuRenderer || 'Standart'}
                      </div>
                      <div className="text-[10px] text-[#7C90AA] font-mono tabular-nums">
                        Başlangıç: {new Date(ds.startedAtMs).toLocaleString('tr-TR')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <AccessLogsTab
            onSelectPatternById={onSelectPatternById}
            onForceLogoutAll={onForceLogoutAll}
            kvkkMask={kvkkMaskEnabled}
            onToggleKvkkMask={() => setKvkkMaskEnabled((v) => !v)}
          />
        </div>
      )}
      </div>
    </CadWorkspaceLayout>
  );
};
