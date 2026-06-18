#!/bin/bash
# Upload static dashboard to GitHub (Mea110403/alcohol-dashboard)

cd "$(dirname "$0")"

git remote remove origin 2>/dev/null
git remote add origin https://github.com/Mea110403/alcohol-dashboard.git

echo ""
echo "Pushing to GitHub..."
echo "If asked to sign in, use your GitHub username + Personal Access Token (not password)."
echo ""

git push -u origin main

if [ $? -eq 0 ]; then
  echo ""
  echo "Done! Now enable Pages:"
  echo "  https://github.com/Mea110403/alcohol-dashboard/settings/pages"
  echo "  Branch: main  |  Folder: / (root)  →  Save"
  echo ""
  echo "Your site (after 1-2 min):"
  echo "  https://Mea110403.github.io/alcohol-dashboard/"
fi
