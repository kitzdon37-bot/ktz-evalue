// Tâche planifiée lancée toutes les heures (Netlify : netlify/functions/cron-horaire.mts).
import { NextResponse, type NextRequest } from "next/server";
import { closeAbandonedAttempts, expireInvitations, pruneLoginData, sendReminders } from "@/lib/jobs/hourly";
import { processGradingQueue } from "@/lib/results";

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  // Vercel envoie « Authorization: Bearer <CRON_SECRET> » : personne d'autre ne peut lancer la tâche.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const result = {
    abandoned: await closeAbandonedAttempts(),
    expired: await expireInvitations(),
    reminders: await sendReminders(),
    // Réponses restées en attente (IA indisponible au moment du test).
    graded: await processGradingQueue({ limit: 40 }),
    pruned: await pruneLoginData(),
  };
  return NextResponse.json(result);
}
