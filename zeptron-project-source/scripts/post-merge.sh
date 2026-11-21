#!/bin/bash
set -e
pnpm install --frozen-lockfile
# Shop/Admin are browser-only demos; never recreate the legacy auth schema.
echo "Database setup skipped: Zeptron runs in demo mode."
