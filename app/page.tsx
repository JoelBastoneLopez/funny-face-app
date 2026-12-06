'use client';

import dynamic from 'next/dynamic';

// Konva y face-api requieren el DOM del navegador (sin SSR)
const FaceEditor = dynamic(() => import('@/components/FaceEditor'), {
  ssr: false,
  loading: () => (
    <div className="h-screen w-screen bg-neutral-950 text-white text-lg font-medium flex items-center justify-center">
      Cargando motor gráfico...
    </div>
  ),
});

export default function Home() {
  return <FaceEditor />;
}