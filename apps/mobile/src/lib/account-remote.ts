import { loadRemoteState, remoteFileStore, saveRemoteState } from "@/lib/vault-remote.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Remote } from "~/lib/account-engine.ts";

/**
 * 계정에 묻고 저장한다. 이 사람으로 로그인돼 있을 때만 묻는다.
 * 열쇠가 풀린 채 물으면 오류가 아니라 "저장된 것이 없다"는 빈 답이 와서, 계정이 비었다고 잘못 알고 휴대폰 것으로 덮게 된다.
 */
export function accountRemote(client: SupabaseClient): (userId: string) => Remote {
  return (userId) => {
    const ready = async (): Promise<SupabaseClient> => {
      const { data } = await client.auth.getSession();
      if (data.session?.user.id !== userId) throw new Error("로그인을 확인하지 못했어요");
      return client;
    };
    const files = async () => remoteFileStore(await ready(), userId);
    return {
      load: async () => loadRemoteState(await ready(), userId),
      save: async (state, version) => saveRemoteState(await ready(), userId, state, version),
      files: {
        list: async () => (await files()).list(),
        put: async (file, bytes) => (await files()).put(file, bytes),
        remove: async (id) => (await files()).remove(id),
      },
    };
  };
}
