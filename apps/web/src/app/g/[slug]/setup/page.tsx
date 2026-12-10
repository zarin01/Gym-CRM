import { can, defaultAnswers, getGymSettings, isSetupComplete, SETUP_DISCIPLINE_KEYS, setupDisciplines, withContext, type SetupAnswers, type SetupDisciplineKey } from "@gym/db";
import { redirect } from "next/navigation";
import { gymContext } from "@/lib/tenant-context";
import { SetupWizard } from "./wizard";

export const metadata = { title: "Set up your gym" };

/** Prefill from what the gym already has, so running setup again starts where they are. */
function initialAnswers(view: Awaited<ReturnType<typeof getGymSettings>>): SetupAnswers {
  const a = defaultAnswers();
  const picked = (view.settings.setup?.disciplines ?? []).filter((d): d is SetupDisciplineKey => (SETUP_DISCIPLINE_KEYS as readonly string[]).includes(d));
  if (!picked.length) return a;
  const f = view.config.features;
  const coach = view.settings.terms?.coach;
  return {
    ...a,
    disciplines: picked,
    ranks: Object.fromEntries(picked.map((d) => [d, f.ranks ? setupDisciplines[d].rankSystems[0]! : "none"])),
    benchmarks: f.benchmarks,
    kids: f.kids,
    sparring: f.sparring,
    coachTerm: coach ?? a.coachTerm,
    inventory: view.settings.inventory ?? a.inventory,
    // Existing plans are never changed by setup; start with none ticked.
    plans: [],
  };
}

export default async function SetupPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, "gym.settings")) redirect(`/g/${slug}`);
  const view = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, (tx) => getGymSettings(tx, ctx.tenantId));
  const rerun = isSetupComplete(view.settings);
  return <SetupWizard slug={slug} gymName={view.name} initial={initialAnswers(view)} rerun={rerun} />;
}
