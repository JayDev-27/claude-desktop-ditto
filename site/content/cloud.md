## Cloud sessions

A cloud session runs its agent on a machine you control instead of your Mac, so it keeps working when your laptop sleeps. Open **Settings → Cloud** and add one or both:

| Where | What you need |
| --- | --- |
| Your SSH server | A host from your SSH config. Ditto signs in with your own SSH keys. |
| GitHub Codespaces | The GitHub CLI, signed in. Ditto lists your codespaces to choose from. |

Choose **Check** to confirm the machine is ready. Ditto looks for git, tmux, and the agent you picked (Claude Code or Codex) and tells you what is missing. Install tmux so sessions survive a server restart.

## Remote Control

Remote Control lets you follow and steer sessions from your phone. Turn on **Settings → General → Remote Control** for every session, or choose **Remote Control** in one session's menu to share just that one.

Scan the pairing code with your phone's camera. Your phone and your Mac need to be on the same Wi-Fi; the connection stays on your local network. The toolbar shows when a phone is connected. Choose **New link** at any time to sign out phones that used the old one.
