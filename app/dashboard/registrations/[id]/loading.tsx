import { PageLoading, Skeleton } from "@/components/ui";
export default function Loading() {
  return (
    <PageLoading label="Loading registration">
      <Skeleton height="28rem" />
    </PageLoading>
  );
}
