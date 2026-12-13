# Security Policy

Homelab Planner is a static, client-side planner: no backend, no accounts, no tracking. The plan you build lives in your browser and in the share link you copy — treat a share link like a network diagram, because it contains the domain and addresses you typed.

## Reporting a vulnerability

Please report security issues privately through GitHub's private vulnerability reporting on this repository (Security tab → Report a vulnerability), rather than opening a public issue. Include what you found, how to reproduce it with example values only, and the impact you believe it has.

Never include a real secret, token, kubeconfig or personal network detail in a report.

## Scope

In scope: the planner code in this repository and the GitOps skeleton it generates (for example, a generated file that would leak a secret into git). Out of scope: third-party apps in the catalogue and the clusters users build from their own plans — report those to the relevant project.

Maintained by Peter Archibong (ArchibongHQ).
