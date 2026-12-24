# Build for the test deployment. Database steps run once a database is connected.
set -e
cd backend
npx prisma generate
if [ -n "$DATABASE_URL" ]; then
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" npx prisma migrate deploy
  node prisma/seed.js
  NODE_PATH="$PWD/node_modules" node ../deploy/demo-seed.js
fi
cd ../plannit
npm run build
