# Security

Report a suspected vulnerability privately through **Security → Report a vulnerability** on the repository that contains the affected code, if enabled. Otherwise contact that repository’s maintainer privately. Do not post secrets, personal details, chat logs, private URLs or working credentials in an issue.

Include the affected commit, the part of the app involved, the expected behaviour and a minimal example with invented data. Fixes target the latest maintained version. Each deployment owner is responsible for applying them and reviewing access to their services.

If a credential was exposed, revoke it at the provider and replace it before cleaning up logs or Git history. A commit that removes the value does not revoke it.
