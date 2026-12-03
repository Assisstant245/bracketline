import { Link } from 'react-router-dom';
import { Button } from '../components/ui';
import { Logo } from '../components/Layout';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface px-4 text-center">
      <Logo light={false} size="lg" />
      <p className="mt-6 text-6xl font-extrabold text-accent">404</p>
      <h1 className="text-xl font-bold text-ink">This page is out of bounds</h1>
      <p className="max-w-sm text-sm text-muted">The page you are looking for does not exist or has moved.</p>
      <div className="mt-2 flex gap-2"><Button as={Link} to="/">Go home</Button><Button as={Link} to="/explore" variant="secondary">Explore tournaments</Button></div>
    </div>
  );
}
