"use client";

import { PostOnFacebook } from "@/components/fb/PostOnFacebook";
import { CraigslistRooms } from "@/components/craigslist/CraigslistRooms";

export default function PostOnFacebookPage() {
  return (
    <>
      <PostOnFacebook />
      <div className="cl-below"><CraigslistRooms /></div>
    </>
  );
}
