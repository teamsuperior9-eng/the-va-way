"use client";

import Link from "next/link";
import { useMember } from "@/lib/member";
import { Emergency } from "@/components/MemberShell";
import { ManagerCard, RentCard, RepairItem } from "@/components/MemberParts";

export default function MemberHome() {
  const { portal, repairs } = useMember();
  const open = repairs.filter((r) => r.status !== "done");
  const first = portal.name.replace(/^(Ms\.|Mr\.)\s*/, "").split(" ")[0];
  return (
    <>
      <h1 className="text-[26px]">Hi {first}.</h1>
      {portal.house ? (
        <p className="muted -mt-2 text-[14px]">{portal.house.address}{portal.house.bed ? ` · bed ${portal.house.bed}` : ""}</p>
      ) : null}
      <RentCard />
      <section className="card flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h3 className="flex-1 text-[16px]">Repairs</h3>
          <Link className="btn sm pri" href="/my/repairs">Report a problem</Link>
        </div>
        {open.length ? (
          <ul>{open.slice(0, 3).map((r) => <RepairItem key={r.id} r={r} />)}</ul>
        ) : (
          <p className="muted text-[14px]">Something broken or not working? Tell {portal.orgName} here and follow along until it&apos;s fixed.</p>
        )}
      </section>
      <ManagerCard />
      <Emergency />
    </>
  );
}
