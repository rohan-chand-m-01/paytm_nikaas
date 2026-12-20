import { NikaasWorkspace } from "@/components/nikaas-workspace";

export default async function Page({ searchParams }: PageProps<"/buyer-pay">) {
  return <NikaasWorkspace role="/buyer-pay" params={await searchParams} />;
}
