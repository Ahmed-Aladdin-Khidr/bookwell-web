# Security release checks

Push/PR security checks use pinned Gitleaks8.30.1 with independently pinned platform artifact hashes and full Git history. Reports contain only rule/file/line/commit/fingerprint metadata, never secret values. A new finding fails the check. No broad path/rule exception is configured in this repository.

CodeQL security-extended analyzes JavaScript/TypeScript, including the React UI, service worker and Node tooling. Its action and setup/checkout actions are pinned to immutable commits. The fail-closed SARIF gate blocks high/critical or error-level findings; medium findings remain visible for review. SARIF extension rule references are validated, with positive/negative regression tests. No pull_request_target or deployment credentials are granted.

Require check, secret-scan and code-security on protected main after their first successful runs; preserve existing protection settings. Native and WordPress checks are separate repository work. This pipeline does not replace role/privacy, dependency, accessibility or production acceptance.
