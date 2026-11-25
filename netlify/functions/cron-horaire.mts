// Tâche programmée Netlify (remplace la section "crons" de vercel.json, ignorée par Netlify).
// Toutes les heures : tentatives abandonnées, invitations expirées, relances, correction en attente.
export default async () => {
  const base = process.env.URL ?? process.env.APP_URL ?? "";
  const res = await fetch(`${base}/api/cron/horaire`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
  });
  console.log("cron horaire:", res.status, (await res.text()).slice(0, 500));
  return new Response(null, { status: res.ok ? 200 : 500 });
};

export const config = { schedule: "0 * * * *" };
