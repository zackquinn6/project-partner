# Project rules

- Budget template reads use the existing project-template authorization helper plus an explicit sign-in guard; this preserves shared catalog access without exposing unrelated private projects.
- Keep budget access regression SQL under scripts/security; run it through the migration tool so checks never require app credentials or modify project records.