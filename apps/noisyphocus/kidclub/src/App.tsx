import { Routes, Route, BrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { TenantBanner } from './contexts/TenantContext';
import { ImpersonationProvider } from './contexts/ImpersonationContext';
import { ProtectRoute } from '@shared/ProtectedRoute';
import { TenantAdminRoute } from './components/TenantAdminRoute';
import { FeatureRoute } from './components/FeatureRoute';
import CompaniesPage from './pages/platform/CompaniesPage';
import FeaturesAdminPage from './pages/admin/FeaturesAdminPage';
import ExplorePage from './pages/explore/ExplorePage';
import NotAuthorizedPage from './pages/NotAuthorizedPage';
import LandingPage from './pages/LandingPage';
import { PublicPartyRequestPage, PublicPartyBookingPage } from './pages/public/PublicPartyPages';
import { Role } from '@shared/models/Roles';
import LoginPage from '@shared/Login';
import { auth, db } from './lib/firebase';
import { Analytics } from './components/Analytics';

// Admin pages
import AdminLayout from './pages/admin/AdminLayout';
import PartyAdminPage from './pages/admin/PartyAdminPage';
import PartyConfigPage from './pages/admin/PartyConfigPage';
import FinancialSummaryPage from './pages/admin/FinancialSummaryPage';
import CalendarPage from './pages/admin/CalendarPage';
import EmailCenterPage from './pages/admin/EmailCenterPage';
import TransportationConfigPage from './pages/admin/transport/TransportationConfigPage';
import CampsAdminPage from './pages/admin/CampsAdminPage';
import EditEmployeePage from './pages/admin/EditEmployeePage';
import DataManagementPage from './pages/admin/DataManagementPage';
import HRPage from './pages/admin/HRPage';
import SubscriptionsAdminPage from './pages/admin/SubscriptionsAdminPage';
import TransportBoardPage from './pages/admin/transportBoard/TransportBoardPage';
import StudyRoomPlannerPage from './pages/admin/StudyRoomPlannerPage';
import BillingAdminPage from './pages/admin/BillingAdminPage';
import DiscountsAdminPage from './pages/admin/DiscountsAdminPage';
import ClientErrorsPage from './pages/admin/ClientErrorsPage';
import AdhocEventsAdminPage from './pages/admin/events/AdhocEventsAdminPage';
import PaymentsPage from './pages/client/PaymentsPage';

// Client pages
import ClientLayout from './pages/client/ClientLayout';
import FamilyDashboardPage from './pages/client/FamilyDashboardPage';
import ChildManagementPage from './pages/client/ChildManagementPage';
import ChildDetailPage from './pages/client/ChildDetailPage';
import FamilyCalendarPage, { ChildCalendarRedirect } from './pages/client/FamilyCalendarPage';
import StudySubscriptionDetailPage from './pages/client/StudySubscriptionDetailPage';
import TransportSubscriptionDetailPage from './pages/client/TransportSubscriptionDetailPage';
import MySubscriptionsPage from './pages/client/MySubscriptionsPage';
import AccountPage from './pages/client/AccountPage';
import AdminHomePage from './pages/admin/AdminHomePage';
import StudyRoomEnrollPage from './pages/client/enrollment/StudyRoomEnrollPage';
import TransportEnrollPage from './pages/client/enrollment/TransportEnrollPage';
import PartyListPage from './pages/client/parties/PartyListPage';
import PartyBookingPage from './pages/client/parties/PartyBookingPage';
import PartyDetailPage from './pages/client/parties/PartyDetailPage';
import ClientCampsPage from './pages/client/camps/ClientCampsPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
// Public one-off event pages (no login)
import EventsListPage from './pages/events/EventsListPage';
import EventSignupPage from './pages/events/EventSignupPage';
import RegistrationPage from './pages/events/RegistrationPage';
import TermsPage from './pages/TermsPage';

/** The test-company bar, hidden on the platform's own pages. */
function CompanyBanner() {
  return <TenantBanner pathname={useLocation().pathname} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ImpersonationProvider>
        <CompanyBanner />
      <Analytics />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        {/* Parties without an account: the request form, and the page every party email links to */}
        <Route path="/festas" element={<FeatureRoute feature="parties"><PublicPartyRequestPage /></FeatureRoute>} />
        <Route path="/festas/reserva/:id" element={<PublicPartyBookingPage />} />
        <Route path="/login" element={<LoginPage auth={auth} db={db} />} />
        <Route path="/eventos" element={<FeatureRoute feature="events"><EventsListPage /></FeatureRoute>} />
        <Route path="/eventos/inscricao/:registrationId" element={<RegistrationPage />} />
        <Route path="/eventos/:eventId" element={<FeatureRoute feature="events"><EventSignupPage /></FeatureRoute>} />

        {/* Any signed-in parent: say what you need, compare the companies that offer it */}
        <Route path="/explorar" element={<ProtectRoute><ExplorePage /></ProtectRoute>} />

        {/* The platform's owner: the companies */}
        <Route path="/plataforma" element={<ProtectRoute requiredRole={Role.Owner}><CompaniesPage /></ProtectRoute>} />

        {/* Pages of a service are behind its feature (FeatureRoute). Pages of something a family already has
            (a subscription, a booking, a registration) are not: switching a service off stops new sign-ups only. */}
        {/* Admin */}
        <Route
          path="/admin"
          element={
            <TenantAdminRoute>
              <AdminLayout />
            </TenantAdminRoute>
          }
        >
          <Route index element={<AdminHomePage />} />
          <Route path="subscriptions" element={<SubscriptionsAdminPage />} />
          <Route path="parties" element={<FeatureRoute feature="parties"><PartyAdminPage /></FeatureRoute>} />
          <Route path="party-config" element={<FeatureRoute feature="parties"><PartyConfigPage /></FeatureRoute>} />
          <Route path="study-pricing" element={<Navigate to="/admin/financial-summary" replace />} />
          <Route path="financial-summary" element={<FeatureRoute feature="financial_summary"><FinancialSummaryPage /></FeatureRoute>} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="email-center" element={<FeatureRoute feature="email"><EmailCenterPage /></FeatureRoute>} />
          <Route path="transport-config" element={<FeatureRoute feature="transport"><TransportationConfigPage /></FeatureRoute>} />
          <Route path="transportes" element={<FeatureRoute feature="transport"><TransportBoardPage /></FeatureRoute>} />
          <Route path="transport-planner" element={<Navigate to="/admin/transportes" replace />} />
          <Route path="camps" element={<FeatureRoute feature="camps"><CampsAdminPage /></FeatureRoute>} />
          <Route path="eventos" element={<FeatureRoute feature="events"><AdhocEventsAdminPage /></FeatureRoute>} />
          <Route path="billing" element={<BillingAdminPage />} />
          <Route path="families" element={<Navigate to="/admin/subscriptions" replace />} />
          <Route path="config/descontos" element={<FeatureRoute feature="discounts"><DiscountsAdminPage /></FeatureRoute>} />
          {/* Legacy redirects */}
          <Route path="study-room-planner" element={<FeatureRoute feature="study_room"><StudyRoomPlannerPage /></FeatureRoute>} />
          <Route path="study-room" element={<Navigate to="/admin/subscriptions" replace />} />
          <Route path="transport" element={<Navigate to="/admin/subscriptions" replace />} />
          <Route path="enrollments" element={<Navigate to="/admin/subscriptions" replace />} />

          {/* Owner-only */}
          <Route path="hr" element={<FeatureRoute feature="staff"><ProtectRoute requiredRole={Role.Owner}><HRPage /></ProtectRoute></FeatureRoute>} />
          <Route path="hr/edit/:employeeId" element={<FeatureRoute feature="staff"><ProtectRoute requiredRole={Role.Owner}><EditEmployeePage /></ProtectRoute></FeatureRoute>} />
          <Route path="funcionalidades" element={<FeaturesAdminPage />} />
          <Route path="data-management" element={<DataManagementPage />} />
          <Route path="client-errors" element={<ClientErrorsPage />} />
        </Route>

        {/* Client portal */}
        <Route
          path="/client"
          element={
            <ProtectRoute>
              <ClientLayout />
            </ProtectRoute>
          }
        >
          <Route index element={<FamilyDashboardPage />} />

          {/* Children */}
          <Route path="children" element={<ChildManagementPage />} />
          <Route path="children/:childId" element={<ChildDetailPage />} />
          {/* The per-child calendar was broken for parents (permission-denied);
              its route now opens the family calendar on that child. */}
          <Route path="children/:childId/calendar" element={<ChildCalendarRedirect />} />

          {/* One calendar for every child and both services */}
          <Route path="calendar" element={<FamilyCalendarPage />} />

          {/* Subscriptions */}
          <Route path="subscriptions" element={<MySubscriptionsPage />} />
          <Route path="enroll/study" element={<FeatureRoute feature="study_room"><StudyRoomEnrollPage /></FeatureRoute>} />
          <Route path="enroll/transport" element={<FeatureRoute feature="transport"><TransportEnrollPage /></FeatureRoute>} />

          {/* Payments. Each invoiced month has its Vendus PDF ("Descarregar
              fatura"). The old Faturas pages read the legacy `invoices`
              collection, which no family has data in; old links redirect. */}
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="invoices/*" element={<Navigate to="/client/payments" replace />} />

          {/* Account */}
          <Route path="account" element={<AccountPage />} />

          {/* Parties */}
          <Route path="parties" element={<FeatureRoute feature="parties"><PartyListPage /></FeatureRoute>} />
          <Route path="parties/new" element={<FeatureRoute feature="parties"><PartyBookingPage /></FeatureRoute>} />
          <Route path="parties/:id" element={<PartyDetailPage />} />

          {/* Camps */}
          <Route path="camps" element={<FeatureRoute feature="camps"><ClientCampsPage /></FeatureRoute>} />

          {/* FamilySchedulePage and ClientSchedulePage were removed: nothing
              linked to either, they showed overlapping subsets of what the
              calendar now shows in one place, and FamilySchedulePage's links
              pointed at routes that do not exist. Both paths redirect so an
              old bookmark still lands somewhere useful. */}
          <Route path="family/schedule" element={<Navigate to="/client/calendar" replace />} />
          <Route path="schedule" element={<Navigate to="/client/calendar" replace />} />
          <Route path="study/:id" element={<StudySubscriptionDetailPage />} />
          <Route path="transport/:id" element={<TransportSubscriptionDetailPage />} />
        </Route>

        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/not-authorized" element={<NotAuthorizedPage />} />
        <Route path="*" element={<div className="p-8 text-center text-gray-500">Página não encontrada</div>} />
      </Routes>
      </ImpersonationProvider>
    </BrowserRouter>
  );
}
