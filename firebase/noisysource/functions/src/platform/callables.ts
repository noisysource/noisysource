import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import {
  bookingFrom, cleanContact, cleanRequest, isOpen, isServiceType, quoteOffer,
  type BookingStatus, type Company, type Offer,
} from "./platform";

/**
 * The KidClub platform (apps/noisysource/platform): a parent asks for a
 * service and books one of the companies that can provide it.
 *
 *   platform_config/settings     {enabled}                  the owner's switch
 *   platform_companies/{id}      Company, minus id          what parents see
 *   platform_accounts/{id}       Account                    plan, add-ons, members
 *   platform_offers/{id}         Offer, minus id
 *   platform_bookings/{id}       Booking, minus id; times are Timestamps
 *
 * Companies and offers are written from the back office, under the Firestore
 * rules. A booking is created here and nowhere else: the price is worked out
 * again on the server from the offer as it is now, so a parent can't choose
 * their own, and a booking can't be made for a service a company switched off.
 *
 * Unlike every other callable in this codebase, this one is for the public:
 * any verified account may call it. So it does nothing until the owner has
 * switched the platform on in this project (platform_config/settings), and a
 * parent can hold only so many open bookings. No external API.
 */

const MAX_OPEN_BOOKINGS = 20;

const db = () => admin.firestore();

export const platformCreateBooking = onCall(async (request) => {
  const token = request.auth?.token;
  if (!request.auth || !token) throw new HttpsError("unauthenticated", "Inicie sessão para reservar.");
  if (token.email_verified !== true || !token.email) {
    throw new HttpsError("permission-denied", "Confirme o seu email para reservar.");
  }
  const settings = await db().doc("platform_config/settings").get();
  if (settings.data()?.enabled !== true) {
    throw new HttpsError("failed-precondition", "A plataforma ainda não está aberta.");
  }

  const data = (request.data ?? {}) as Record<string, unknown>;
  const offerId = typeof data.offerId === "string" ? data.offerId : "";
  if (!offerId || offerId.includes("/")) throw new HttpsError("invalid-argument", "Serviço em falta.");

  const offerSnap = await db().doc(`platform_offers/${offerId}`).get();
  if (!offerSnap.exists) throw new HttpsError("not-found", "Este serviço já não existe.");
  const offer = { id: offerSnap.id, ...offerSnap.data() } as Offer;
  if (!isServiceType(offer.service)) throw new HttpsError("failed-precondition", "Serviço inválido.");
  const companySnap = await db().doc(`platform_companies/${offer.companyId}`).get();
  if (!companySnap.exists) throw new HttpsError("not-found", "Esta empresa já não existe.");
  const company = { id: companySnap.id, ...companySnap.data() } as Company;

  let serviceRequest, contact;
  try {
    serviceRequest = cleanRequest(offer.service, data.request);
    contact = cleanContact(data.contact);
  } catch (e) {
    throw new HttpsError("invalid-argument", e instanceof Error ? e.message : String(e));
  }

  const quote = quoteOffer(offer, company, serviceRequest);
  if ("reason" in quote) throw new HttpsError("failed-precondition", quote.reason);
  // The parent confirmed a price; if the company changed it meanwhile, say so
  // instead of booking at another.
  if (data.expectedPriceCents !== undefined && data.expectedPriceCents !== quote.option.priceCents) {
    throw new HttpsError("aborted", "O preço deste serviço mudou. Veja as opções outra vez.");
  }

  const mine = await db().collection("platform_bookings").where("parentUid", "==", request.auth.uid).limit(200).get();
  const open = mine.docs.filter((d) => isOpen(d.get("status") as BookingStatus)).length;
  if (open >= MAX_OPEN_BOOKINGS) {
    throw new HttpsError("resource-exhausted", "Tem muitos pedidos em aberto. Cancele algum antes de fazer outro.");
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const ref = await db().collection("platform_bookings").add({
    ...bookingFrom(quote.option, offer.service, serviceRequest),
    parentUid: request.auth.uid,
    parentEmail: token.email,
    parentName: contact.name,
    parentPhone: contact.phone,
    createdAt: now,
    updatedAt: now,
  });
  return { bookingId: ref.id, priceCents: quote.option.priceCents, status: quote.option.waitingList ? "waiting" : "requested" };
});
