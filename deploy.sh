#!/bin/bash

# GDELT Event Search & Analysis Application
# Deployment Script for GitHub Pages

echo "=========================================="
echo "GDELT App Deployment Script"
echo "=========================================="
echo ""

# Check if git is initialized
if [ ! -d ".git" ]; then
    echo "Initializing Git repository..."
    git init
    git branch -M main
else
    echo "Git repository already initialized."
fi

# Add all files
echo "Adding files to Git..."
git add .

# Commit changes
echo "Committing changes..."
read -p "Enter commit message (or press Enter for default): " commit_msg
if [ -z "$commit_msg" ]; then
    commit_msg="Update GDELT application"
fi
git commit -m "$commit_msg"

# Check if remote exists
if ! git remote | grep -q "origin"; then
    echo ""
    echo "No remote repository configured."
    read -p "Enter your GitHub repository URL: " repo_url
    git remote add origin "$repo_url"
else
    echo "Remote repository already configured."
fi

# Push to GitHub
echo ""
echo "Pushing to GitHub..."
git push -u origin main

echo ""
echo "=========================================="
echo "Deployment Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Go to your GitHub repository"
echo "2. Navigate to Settings > Pages"
echo "3. Select 'main' branch as source"
echo "4. Click Save"
echo "5. Your app will be live at:"
echo "   https://YOUR_USERNAME.github.io/REPO_NAME/"
echo ""
echo "=========================================="

