import { useState } from 'react';
import { useAuth } from './context/AuthContext';
import type { NavPage } from './types';
import { AppShell } from './layouts/AppShell';
import { LoadingState } from './components/LoadingState';
import { AuthPage } from './pages/auth/AuthPage';
import { OnboardingPage } from './pages/onboarding/OnboardingPage';
import { HomePage } from './pages/home/HomePage';
import { TutorPage } from './pages/tutor/TutorPage';
import { LearnPage } from './pages/learn/LearnPage';
import { PracticePage } from './pages/practice/PracticePage';
import { ProgressPage } from './pages/progress/ProgressPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { AdminPage } from './pages/admin/AdminPage';

export default function App() {
  const { user, loading } = useAuth();
  const [page, setPage] = useState<NavPage>('home');
  const [navContext, setNavContext] = useState<Record<string, any>>({});

  const navigate = (nextPage: NavPage, context: Record<string, any> = {}) => {
    setNavContext(context);
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slateink-950">
        <LoadingState label="Starting Cadence…" />
      </div>
    );
  }

  if (!user) {
    return <AuthPage onSuccess={() => setPage('home')} />;
  }

  if (!user.profile?.onboardingCompleted && user.role !== 'ADMIN') {
    return <OnboardingPage onComplete={() => setPage('home')} />;
  }

  return (
    <AppShell activePage={page} onNavigate={(p) => navigate(p)}>
      {page === 'home' && <HomePage onNavigate={navigate} />}
      {page === 'tutor' && (
        <TutorPage
          key={`${navContext.tab ?? 'text'}-${navContext.conversationId ?? ''}`}
          initialTab={navContext.tab === 'voice' ? 'voice' : 'text'}
          initialConversationId={navContext.conversationId}
        />
      )}
      {page === 'learn' && (
        <LearnPage
          key={`${navContext.tab ?? 'grammar'}-${navContext.lessonId ?? ''}`}
          initialTab={navContext.tab ?? 'grammar'}
          initialLessonId={navContext.lessonId}
        />
      )}
      {page === 'practice' && (
        <PracticePage
          key={navContext.tab ?? 'roleplays'}
          initialTab={navContext.tab ?? 'roleplays'}
          onNavigate={navigate}
        />
      )}
      {page === 'progress' && <ProgressPage />}
      {page === 'profile' && <ProfilePage />}
      {page === 'admin' && <AdminPage />}
    </AppShell>
  );
}
