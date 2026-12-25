import ExperienceEditor from "@/components/admin/ExperienceEditor";

export default async function EditExperiencePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ExperienceEditor key={id} id={id} />;
}
