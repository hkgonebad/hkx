import BlogEditor from "@/components/admin/BlogEditor";

export default async function EditBlogPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BlogEditor key={id} id={id} />;
}
