// Support documents (utils/supportDocuments.ts): read live, written by the book's keeper. Linking
// a bank movement touches only its document fields, which the rules allow even once reconciled.

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db, FINHUB_BOOK_ID } from '../firebase';
import type { SupportDocument } from '../utils/supportDocuments';

const path = (c: string) => `finhub_books/${FINHUB_BOOK_ID}/${c}`;
export const newSupportId = () => `sup_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const useSupportDocuments = () => {
  const [docs, setDocs] = useState<SupportDocument[]>([]);
  const [error, setError] = useState('');
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, path('supportDocuments')), where('userId', '==', FINHUB_BOOK_ID)),
        (snap) => setDocs(snap.docs.map((d) => ({ ...(d.data() as Omit<SupportDocument, 'id'>), id: d.id })).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt) || a.date.localeCompare(b.date))),
        (e) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [],
  );
  return { supportDocs: docs, error };
};

export const createSupportDocument = (d: Omit<SupportDocument, 'id' | 'userId'>) =>
  setDoc(doc(db, path('supportDocuments'), newSupportId()), { ...d, userId: FINHUB_BOOK_ID, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

/** He found it himself: the movement's document, by its Drive link. */
export const markSupportFound = (id: string, link: { fileName: string; driveWebViewLink: string }) =>
  updateDoc(doc(db, path('supportDocuments'), id), { status: 'found', fileName: link.fileName, driveWebViewLink: link.driveWebViewLink, foundIn: 'manual', updatedAt: serverTimestamp() });

/** A bank movement gets its document's link. */
export const linkTransactionDocument = (transactionId: string, link: { driveFileId: string; driveWebViewLink: string }) =>
  updateDoc(doc(db, path('transactions'), transactionId), { driveFileId: link.driveFileId, driveWebViewLink: link.driveWebViewLink, updatedAt: serverTimestamp() });
