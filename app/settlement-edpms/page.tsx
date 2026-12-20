import { NikaasWorkspace } from "@/components/nikaas-workspace";

export default async function Page({ searchParams }: PageProps<"/settlement-edpms">) {
  return <NikaasWorkspace role="/settlement-edpms" params={await searchParams} />;
}
