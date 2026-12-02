import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useListReturnUrl } from '../../lib/listReturn';
import { Button } from './Button';

export function ReturnToSearch() {
  const navigate = useNavigate();
  const listUrl = useListReturnUrl();
  if (listUrl === null) return null;
  return (
    <Button
      size="sm"
      title="Go back to the search results you came from"
      onClick={() => navigate(listUrl)}
    >
      <ArrowLeft size={20} aria-hidden="true" />
      Return to search
    </Button>
  );
}
