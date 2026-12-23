import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20">
      <h1 className="text-5xl font-extrabold text-accent">404</h1>
      <p className="text-lg font-semibold mt-2">Page not found</p>
      <p className="text-sm text-text-secondary mt-1 mb-6">
        The track or page you&apos;re looking for doesn&apos;t exist.
      </p>
      <Link to="/">
        <Button>Back to Home</Button>
      </Link>
    </div>
  );
}
