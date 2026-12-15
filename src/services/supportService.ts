import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SupportTicket,
  SupportTicketReply,
  SupportTicketStatus,
  UserProfile,
} from '../types';

export interface CreateSupportTicketInput {
  uid?: string | null;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  subject: string;
  category: SupportTicket['category'];
  message: string;
  source: SupportTicket['source'];
}

export const SUPPORT_CATEGORY_LABELS: Record<SupportTicket['category'], string> = {
  technical: 'Teknik Destek & Makine Ayarı',
  pattern: 'Desen, Tahar & Simülasyon',
  sales: 'Paketler, Lisans & Teklif',
  account: 'Hesap & Yetkilendirme',
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Yanıt Bekliyor',
  answered: 'Yanıtlandı',
  closed: 'Çözüldü / Kapatıldı',
};

export async function submitSupportTicket(input: CreateSupportTicketInput): Promise<SupportTicket> {
  const cleanName = input.name.trim().slice(0, 120);
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 200);
  const cleanCompany = (input.company || '').trim().slice(0, 140);
  const cleanPhone = (input.phone || '').trim().slice(0, 40);
  const cleanSubject = input.subject.trim().slice(0, 180);
  const cleanMessage = input.message.trim().slice(0, 3000);

  if (cleanName.length < 2) {
    throw new Error('Lütfen en az 2 karakterlik ad soyad girin.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Lütfen geçerli bir e-posta adresi girin.');
  }
  if (cleanSubject.length < 2) {
    throw new Error('Lütfen destek konusu başlığını yazın.');
  }
  if (cleanMessage.length < 5) {
    throw new Error('Lütfen mesajınızı en az 5 karakter olacak şekilde detaylandırın.');
  }

  const nowIso = new Date().toISOString();
  const id = `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const ticket: SupportTicket = {
    id,
    uid: input.uid ? input.uid.trim().slice(0, 128) : '',
    name: cleanName,
    email: cleanEmail,
    company: cleanCompany,
    phone: cleanPhone,
    subject: cleanSubject,
    category: input.category,
    message: cleanMessage,
    source: input.source,
    status: 'open',
    createdAt: nowIso,
    updatedAt: nowIso,
    replies: [],
  };

  try {
    await setDoc(doc(db, 'support_tickets', id), ticket);
    return ticket;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `support_tickets/${id}`);
    throw err;
  }
}

export function subscribeToMySupportTickets(
  uid: string | undefined | null,
  callback: (tickets: SupportTicket[]) => void
): () => void {
  if (!uid) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, 'support_tickets'),
    where('uid', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as SupportTicket)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'support_tickets');
      callback([]);
    }
  );
}

export function subscribeToAllSupportTickets(
  callback: (tickets: SupportTicket[]) => void
): () => void {
  const q = query(
    collection(db, 'support_tickets'),
    orderBy('updatedAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as SupportTicket));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'support_tickets');
      callback([]);
    }
  );
}

export async function replyToSupportTicket(params: {
  ticket: SupportTicket;
  replyMessage: string;
  adminProfile: UserProfile;
  nextStatus?: SupportTicketStatus;
}): Promise<void> {
  const cleanReply = params.replyMessage.trim().slice(0, 3000);
  if (cleanReply.length < 2) {
    throw new Error('Lütfen en az 2 karakterlik bir yanıt yazın.');
  }

  const nowIso = new Date().toISOString();
  const newReply: SupportTicketReply = {
    id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderEmail: params.adminProfile.email,
    senderName: params.adminProfile.displayName || 'Süper Yönetici',
    senderRole: 'super_admin',
    message: cleanReply,
    createdAt: nowIso,
  };

  const existingReplies = Array.isArray(params.ticket.replies) ? params.ticket.replies : [];
  const nextReplies = [...existingReplies, newReply].slice(-50);

  try {
    await updateDoc(doc(db, 'support_tickets', params.ticket.id), {
      adminReply: cleanReply,
      repliedBy: params.adminProfile.email,
      repliedAt: nowIso,
      updatedAt: nowIso,
      status: params.nextStatus || 'answered',
      replies: nextReplies,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${params.ticket.id}`);
    throw err;
  }
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${ticketId}`);
    throw err;
  }
}

export async function deleteSupportTicket(ticketId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'support_tickets', ticketId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `support_tickets/${ticketId}`);
    throw err;
  }
}
