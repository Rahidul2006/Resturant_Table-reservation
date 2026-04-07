import { MongoClient, ObjectId, ServerApiVersion } from 'mongodb';
import { hashPassword } from './auth.js';

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || 'restaurant_reservation';

if (!MONGODB_URI) {
  throw new Error('Please define the MONGODB_URI environment variable inside .env');
}

/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development. This prevents connections growing exponentially
 * during API Route usage.
 */
let cachedClient = global.mongoClient;
let cachedDb = global.mongoDb;

export async function connectToDatabase() {
  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  const client = new MongoClient(MONGODB_URI, {
    serverApi: {
      version: ServerApiVersion.v1,
      strict: true,
      deprecationErrors: true,
    }
  });

  await client.connect();
  const db = client.db(MONGODB_DB_NAME);

  if (process.env.NODE_ENV !== 'production') {
    global.mongoClient = client;
    global.mongoDb = db;
  }

  cachedClient = client;
  cachedDb = db;

  return { client, db };
}

export async function getDb() {
  const { db } = await connectToDatabase();
  return db;
}

export async function getCollection(name) {
  const db = await getDb();
  return db.collection(name);
}

// Re-export ObjectId for easy usage
export { ObjectId };

export async function initializeDatabase() {
  const db = await getDb();

  // Create Collections
  const collections = await db.listCollections().toArray();
  const collectionNames = collections.map(c => c.name);

  if (!collectionNames.includes('admins')) {
    await db.createCollection('admins');
  }
  if (!collectionNames.includes('sections')) {
    await db.createCollection('sections');
  }
  if (!collectionNames.includes('tables')) {
    await db.createCollection('tables');
  }
  if (!collectionNames.includes('reservations')) {
    await db.createCollection('reservations');
  }
  if (!collectionNames.includes('payments')) {
    await db.createCollection('payments');
  }

  // Create Indexes
  const adminsCollection = db.collection('admins');
  await adminsCollection.createIndex({ email: 1 }, { unique: true });

  const sectionsCollection = db.collection('sections');
  await sectionsCollection.createIndex({ name: 1 }, { unique: true });

  const tablesCollection = db.collection('tables');
  await tablesCollection.createIndex({ table_number: 1, section_id: 1 }, { unique: true });
  await tablesCollection.createIndex({ section_id: 1 });

  const reservationsCollection = db.collection('reservations');
  await reservationsCollection.createIndex({ table_id: 1, reservation_date: 1, reservation_time: 1, status: 1 });
  await reservationsCollection.createIndex({ reservation_date: 1, status: 1 });

  const paymentsCollection = db.collection('payments');
  await paymentsCollection.createIndex({ gateway_order_id: 1 }, { unique: true, sparse: true });
  await paymentsCollection.createIndex({ reservation_id: 1 });

  // Seed default admin if missing
  const adminCount = await adminsCollection.countDocuments();
  if (adminCount === 0) {
    const defaultAdminEmail = String(process.env.ADMIN_EMAIL ?? 'admin@restaurant.com').toLowerCase().trim();
    const defaultAdminPassword = String(process.env.ADMIN_PASSWORD ?? 'admin123');

    await adminsCollection.insertOne({
      email: defaultAdminEmail,
      password_hash: hashPassword(defaultAdminPassword),
      created_at: new Date().toISOString()
    });
  }
}

// Do not call initializeDatabase here automatically, it should be awaited where needed, 
// or called during startup if possible (e.g. at the first connection).
// To keep it simple, we can have a flag.
let isInitialized = false;
export async function ensureInitialized() {
  if (isInitialized) return;
  await initializeDatabase();
  isInitialized = true;
}
