"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import type { Profile } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import { setAvatarUrl, updateProfile, type ProfileState } from "./actions";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function AvatarUploader({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState(profile.avatar_url);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const name = profile.display_name || profile.username;

  function upload(file: File) {
    setError(null);
    const ext = AVATAR_TYPES[file.type];
    if (!ext) return setError("Use a JPG, PNG or WebP image.");
    if (file.size > MAX_AVATAR_BYTES) return setError("Choose an image under 2 MB.");

    startBusy(async () => {
      const supabase = createClient();
      const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type });
      if (uploadError) {
        setError("Your photo could not be uploaded. Try again.");
        return;
      }
      const publicUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      const result = await setAvatarUrl(publicUrl);
      if (!result.ok) {
        setError(result.error ?? "Your photo could not be saved.");
        return;
      }
      setUrl(publicUrl);
    });
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar url={url} name={name} size={64} frame={profile.frame} />
      <div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label="Upload a profile photo"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
            e.target.value = "";
          }}
        />
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Uploading…" : url ? "Change photo" : "Upload photo"}
        </Button>
        <p className="mt-1.5 text-xs text-ink-faint" role={error ? "alert" : undefined}>
          {error ? <span className="text-danger">{error}</span> : "JPG, PNG or WebP, up to 2 MB."}
        </p>
      </div>
    </div>
  );
}

export function ProfileForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateProfile, {});
  const fe = state.fieldErrors ?? {};
  // After a submit, show what was submitted; otherwise the saved profile.
  const v = (key: keyof Profile) => state.values?.[key] ?? String(profile[key] ?? "");

  return (
    <form action={action} className="space-y-4" noValidate>
      <Card>
        <CardHeader eyebrow="Identity" title="Profile" />
        <div className="space-y-5">
          <AvatarUploader profile={profile} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name" htmlFor="display_name" error={fe.display_name}>
              <Input id="display_name" name="display_name" maxLength={60} defaultValue={v("display_name")} autoComplete="name" />
            </Field>
            <Field label="Username" htmlFor="username" error={fe.username} hint="Lowercase letters, numbers and underscores.">
              <Input id="username" name="username" maxLength={24} defaultValue={v("username")} autoCapitalize="none" spellCheck={false} />
            </Field>
          </div>
          <Field label="Bio" htmlFor="bio" error={fe.bio}>
            <Textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={v("bio")} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Direction" title="Mission and goals" />
        <div className="space-y-5">
          <Field label="Personal mission statement" htmlFor="mission_statement" error={fe.mission_statement}>
            <Textarea id="mission_statement" name="mission_statement" rows={4} maxLength={600} defaultValue={v("mission_statement")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Short-term goals" htmlFor="short_term_goals" error={fe.short_term_goals} hint="The next 3–12 months.">
              <Textarea id="short_term_goals" name="short_term_goals" rows={4} maxLength={1000} defaultValue={v("short_term_goals")} />
            </Field>
            <Field label="Long-term goals" htmlFor="long_term_goals" error={fe.long_term_goals} hint="The next 3–10 years.">
              <Textarea id="long_term_goals" name="long_term_goals" rows={4} maxLength={1000} defaultValue={v("long_term_goals")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Spiritual path"
              htmlFor="spiritual_path"
              error={fe.spiritual_path}
              hint="Optional. Your faith or philosophy, in your own words — ASCEND AI follows it and never imposes one."
            >
              <Input id="spiritual_path" name="spiritual_path" maxLength={80} defaultValue={v("spiritual_path")} placeholder="e.g. Christian, Muslim, Stoic, secular" />
            </Field>
            <Field label="Hours per week" htmlFor="hours_per_week" error={fe.hours_per_week} hint="What you can realistically commit.">
              <Input id="hours_per_week" name="hours_per_week" type="number" inputMode="numeric" min={1} max={80} defaultValue={v("hours_per_week") || "5"} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Privacy" title="Who sees what" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Money amounts" htmlFor="money_visibility" hint="Private by default. Leaderboards never rank by money.">
            <Select id="money_visibility" name="money_visibility" defaultValue={v("money_visibility")}>
              <option value="private">Private — only me</option>
              <option value="squad">My squad</option>
              <option value="public">Public</option>
            </Select>
          </Field>
          <Field label="Profile" htmlFor="profile_visibility" hint="Your squad always sees your name, photo, level and frame. Public puts you in the Community: other ASCEND members see your level, badges, pillar scores and mission statement — never money.">
            <Select id="profile_visibility" name="profile_visibility" defaultValue={v("profile_visibility")}>
              <option value="private">Private — only me</option>
              <option value="squad">My squad</option>
              <option value="public">Public — every ASCEND member</option>
            </Select>
          </Field>
        </div>
      </Card>

      {state.error ? <Notice>{state.error}</Notice> : null}
      {state.ok ? <Notice tone="success">Your profile is saved.</Notice> : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
