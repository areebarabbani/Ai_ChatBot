"use client";

import { getInitials } from "@/lib/storage";
import type { UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "size-7 text-[11px]",
  md: "size-8 text-xs",
  lg: "size-14 text-lg",
  xl: "size-20 text-2xl",
};

export function UserAvatar({
  profile,
  size = "md",
  className,
}: {
  profile: UserProfile;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  if (profile.avatarDataUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={profile.fullName || profile.displayName || "User avatar"}
        className={cn(
          "shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15",
          SIZES[size],
          className
        )}
        src={profile.avatarDataUrl}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 font-semibold text-white ring-1 ring-black/10 dark:from-indigo-400 dark:to-violet-500 dark:ring-white/15",
        SIZES[size],
        className
      )}
    >
      {getInitials(profile)}
    </div>
  );
}
