import { lazy, Suspense } from "react";
import { Switch, Route, Redirect, Router as WouterRouter } from "wouter";
import {
  LandingPageSkeleton,
  DashboardSkeleton,
  UrbanizationLandingSkeleton,
  UrbanizationDashboardSkeleton,
  ContentPageSkeleton,
  SimplePageSkeleton,
} from "@/components/PageSkeletons";

const LandingPage             = lazy(() => import("@/pages/LandingPage").then(m => ({ default: m.LandingPage })));
const AboutPage               = lazy(() => import("@/pages/AboutPage").then(m => ({ default: m.AboutPage })));
const Dashboard               = lazy(() => import("@/pages/Dashboard").then(m => ({ default: m.Dashboard })));
const UrbanizationPage        = lazy(() => import("@/pages/UrbanizationPage").then(m => ({ default: m.UrbanizationPage })));
const UrbanizationLandingPage = lazy(() => import("@/pages/UrbanizationLandingPage").then(m => ({ default: m.UrbanizationLandingPage })));
const PrivacyPage             = lazy(() => import("@/pages/PrivacyPage").then(m => ({ default: m.PrivacyPage })));
const NotFound                = lazy(() => import("@/pages/not-found"));

function S({ fallback, children }: { fallback: React.ReactNode; children: React.ReactNode }) {
  return <Suspense fallback={fallback}>{children}</Suspense>;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <S fallback={<LandingPageSkeleton />}><LandingPage /></S>
      </Route>

      <Route path="/about">
        <S fallback={<ContentPageSkeleton />}><AboutPage /></S>
      </Route>

      <Route path="/privacy">
        <S fallback={<ContentPageSkeleton />}><PrivacyPage /></S>
      </Route>

      {/* Old URL: the ethics page was merged into the privacy page. */}
      <Route path="/ethics"><Redirect to="/privacy" /></Route>

      <Route path="/dashboard">
        <S fallback={<DashboardSkeleton />}><Dashboard /></S>
      </Route>

      <Route path="/urbanization">
        <S fallback={<UrbanizationLandingSkeleton />}><UrbanizationLandingPage /></S>
      </Route>

      <Route path="/urbanization/dashboard">
        <S fallback={<UrbanizationDashboardSkeleton />}><UrbanizationPage /></S>
      </Route>

      <Route>
        <S fallback={<SimplePageSkeleton />}><NotFound /></S>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <Router />
    </WouterRouter>
  );
}

export default App;
