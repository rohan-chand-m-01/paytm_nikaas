import { redirect } from "next/navigation";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { quote_id: id } = await searchParams;
  redirect(typeof id === "string" ? `/buyer-pay?quote_id=${encodeURIComponent(id)}` : "/exporter");
}
