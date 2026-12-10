import { Link, Route, Routes } from 'react-router-dom';
import { Layout, Protected } from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Create from './pages/Create.jsx';
import Scanner from './pages/Scanner.jsx';
import Gallery from './pages/Gallery.jsx';
import Dashboard from './pages/Dashboard.jsx';
import { Forgot, Login, Register, Reset } from './pages/Auth.jsx';
import { About, Contact, Privacy, Terms } from './pages/Info.jsx';

function NotFound() {
  return (
    <div className="container">
      <div className="auth-wrap">
        <div className="auth-card center">
          <h1>404</h1>
          <p className="muted" style={{ margin: '10px 0 20px' }}>
            That page does not exist. The hidden link may have moved.
          </p>
          <Link className="btn btn-primary" to="/">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/create" element={<Create />} />
        <Route path="/scanner" element={<Scanner />} />
        <Route
          path="/gallery"
          element={
            <Protected>
              <Gallery />
            </Protected>
          }
        />
        <Route
          path="/dashboard"
          element={
            <Protected>
              <Dashboard />
            </Protected>
          }
        />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<Forgot />} />
        <Route path="/reset-password" element={<Reset />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
