import { redirect } from 'next/navigation';

// The checkout lives inside the results page (#unlock-dossier). Old links (/pay) still work: ?pay=1 scrolls to it.
export default async function Pay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  redirect(`/s/${id}/results?pay=1${sp.from ? `&from=${encodeURIComponent(sp.from)}` : ''}`);
}
