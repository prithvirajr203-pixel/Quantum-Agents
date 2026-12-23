import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { useApp } from './store';
import Account from './pages/Account';
import Analytics from './pages/Analytics';
import Automation from './pages/Automation';
import Connect from './pages/Connect';
import Engagement from './pages/Engagement';
import Experiments from './pages/Experiments';
import History from './pages/History';
import Login from './pages/Login';
import Master from './pages/Master';
import Overview from './pages/Overview';
import PostingAgent from './pages/PostingAgent';
import Posts from './pages/Posts';
import ReelAnalysis from './pages/ReelAnalysis';
import Reports from './pages/Reports';
import SelectedPost from './pages/SelectedPost';
import AudienceAgent from './pages/agents/AudienceAgent';
import CompetitorAgent from './pages/agents/CompetitorAgent';
import DistributionAgent from './pages/agents/DistributionAgent';
import FollowerGrowthAgent from './pages/agents/FollowerGrowthAgent';
import HashtagAgent from './pages/agents/HashtagAgent';
import OptimizationAgent from './pages/agents/OptimizationAgent';
import PostAnalysisAgent from './pages/agents/PostAnalysisAgent';

export default function App() {
  const { token, ready, connection } = useApp();
  if (!token) return <Login />;
  if (!ready) return <div className="login"><div className="login-card" style={{ textAlign: 'center' }}><p style={{ margin: 0 }}>Loading your dashboard…</p></div></div>;
  if (!connection) return <Connect />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="posts" element={<Posts />} />
        <Route path="selected" element={<SelectedPost />} />
        <Route path="post-analysis" element={<PostAnalysisAgent />} />
        <Route path="reel-analysis" element={<ReelAnalysis />} />
        <Route path="audience" element={<AudienceAgent />} />
        <Route path="hashtags" element={<HashtagAgent />} />
        <Route path="competitors" element={<CompetitorAgent />} />
        <Route path="engagement" element={<Engagement />} />
        <Route path="distribution" element={<DistributionAgent />} />
        <Route path="follower-growth" element={<FollowerGrowthAgent />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="optimization" element={<OptimizationAgent />} />
        <Route path="master" element={<Master />} />
        <Route path="reports" element={<Reports />} />
        <Route path="experiments" element={<Experiments />} />
        <Route path="history" element={<History />} />
        <Route path="automation" element={<Automation />} />
        <Route path="studio" element={<PostingAgent />} />
        <Route path="account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
