import { useEffect, useState } from "react";

import { lookupAdminRole, type AdminAccess } from "@/lib/admin-access";
import { getSupabase } from "@/lib/supabase";

/**
 * 지금 로그인한 사람이 관리자 목록(public.admins)에 있는지와 역할(owner/staff)을 돌려준다.
 * 정적 HTML과 첫 그림은 항상 "checking"이라 관리자 화면 내용이 HTML에 들어가지 않는다.
 */
export function useAdminAccess(): AdminAccess {
  const [access, setAccess] = useState<AdminAccess>("checking");

  useEffect(() => {
    const client = getSupabase();
    if (!client) {
      setAccess("signed-out");
      return undefined;
    }
    let cancelled = false;
    let currentUser: string | null | undefined;
    const apply = (userId: string | null) => {
      if (cancelled || userId === currentUser) return;
      currentUser = userId;
      if (!userId) {
        setAccess("signed-out");
        return;
      }
      setAccess("checking");
      void lookupAdminRole(client, userId).then(
        (role) => {
          if (!cancelled && currentUser === userId) setAccess(role ?? "denied");
        },
        () => {
          if (!cancelled && currentUser === userId) setAccess("denied");
        },
      );
    };
    void client.auth.getSession().then(
      ({ data }) => apply(data.session?.user.id ?? null),
      () => apply(null),
    );
    // 콜백 안에서 바로 Supabase를 부르면 인증 잠금에 걸릴 수 있어 한 박자 미룬다(supabase-js 안내).
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      setTimeout(() => apply(userId), 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  return access;
}
