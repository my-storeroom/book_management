import { useEffect, useState } from 'react';

/** 1ページの表示件数。画面幅に応じて自動で決める（手動の変更はなし） */
function perPageFor(width: number): number {
  if (width < 640) return 10;
  if (width < 1024) return 15;
  return 20;
}

export function usePerPage(): number {
  const [perPage, setPerPage] = useState(() => perPageFor(window.innerWidth));
  useEffect(() => {
    const onResize = () => setPerPage(perPageFor(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return perPage;
}
