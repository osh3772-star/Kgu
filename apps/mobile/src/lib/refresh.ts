import { useCallback, useState } from "react";

import { say } from "~/components/toast";
import { syncNow } from "~/lib/account";
import { refreshNotices } from "~/state";

/** 당겨서 새로 받기: 새 공고와, 로그인했으면 PC에서 고친 내 정보까지. 못 받으면 지난 것을 보고 있다고 말해 준다 */
export function useRefresh(): { readonly refreshing: boolean; readonly refresh: () => void } {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(() => {
    setRefreshing(true);
    void Promise.all([refreshNotices(), syncNow()]).then(([noticed, synced]) => {
      setRefreshing(false);
      if (!noticed) say("인터넷이 안 돼서 지난 공고를 보여 드려요");
      else if (!synced) say("내 계정과 맞추지 못했어요. 곧 다시 해 볼게요");
    });
  }, []);
  return { refreshing, refresh };
}
