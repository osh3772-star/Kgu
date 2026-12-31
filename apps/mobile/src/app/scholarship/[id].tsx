import { useLocalSearchParams, useRouter } from "expo-router";

import { ScholarshipDetail } from "~/components/scholarship-detail";

/** 장학금 하나. 아래에서 올라오고, 위로 끌면 화면을 채운다 */
export default function ScholarshipSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <ScholarshipDetail id={id} onClose={() => router.back()} />;
}
