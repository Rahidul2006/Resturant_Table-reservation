import mongoose from 'mongoose';
import { hashPassword } from './auth.js';

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error('Please define the MONGODB_URI environment variable inside .env');
}

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

export const ObjectId = mongoose.Types.ObjectId;

// Define Schemas
const adminSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password_hash: { type: String, required: true },
  created_at: { type: String }
}, { collection: 'admins' });

const sectionSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  description: { type: String }
}, { collection: 'sections' });

const tableSchema = new mongoose.Schema({
  table_number: { type: String, required: true },
  capacity: { type: Number, required: true },
  section_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Section' },
  layout_row: { type: Number, default: 0 },
  layout_col: { type: Number, default: 0 },
  status: { type: String, default: 'active', enum: ['active', 'inactive'] },
  created_at: { type: String }
}, { collection: 'tables' });
tableSchema.index({ table_number: 1, section_id: 1 }, { unique: true });

const reservationSchema = new mongoose.Schema({
  customer_name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, required: true },
  guests: { type: Number, required: true },
  reservation_date: { type: String, required: true },
  reservation_time: { type: String, required: true },
  table_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Table' },
  section_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Section' },
  status: { type: String, default: 'pending', enum: ['pending', 'confirmed', 'cancelled'] },
  created_at: { type: String }
}, { collection: 'reservations' });
reservationSchema.index({ table_id: 1, reservation_date: 1, reservation_time: 1, status: 1 });
reservationSchema.index({ reservation_date: 1, status: 1 });

const paymentSchema = new mongoose.Schema({
  reservation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation' },
  amount: { type: Number },
  currency: { type: String, default: 'INR' },
  gateway_order_id: { type: String, unique: true, sparse: true },
  gateway_payment_id: { type: String },
  payment_status: { type: String, default: 'pending', enum: ['pending', 'success', 'failed'] },
  created_at: { type: String }
}, { collection: 'payments' });

export const Admin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
export const Section = mongoose.models.Section || mongoose.model('Section', sectionSchema);
export const Table = mongoose.models.Table || mongoose.model('Table', tableSchema);
export const Reservation = mongoose.models.Reservation || mongoose.model('Reservation', reservationSchema);
export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);

let isInitialized = false;

export async function ensureInitialized() {
  if (cached.conn) {
    if (!isInitialized) await initializeDatabase();
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = { 
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
      family: 4,
      dbName: process.env.MONGODB_DB_NAME || 'restaurant_reservation'
    };
    cached.promise = mongoose.connect(MONGODB_URI, opts).then((mongoose) => mongoose);
  }
  
  cached.conn = await cached.promise;
  
  if (!isInitialized) {
    await initializeDatabase();
    isInitialized = true;
  }
  
  return cached.conn;
}

export async function initializeDatabase() {
  // Sync indexes according to Mongoose schemas
  await Admin.syncIndexes();
  await Section.syncIndexes();
  await Table.syncIndexes();
  await Reservation.syncIndexes();
  await Payment.syncIndexes();

  const adminCount = await Admin.countDocuments();
  if (adminCount === 0) {
    const defaultAdminEmail = String(process.env.ADMIN_EMAIL ?? 'admin@restaurant.com').toLowerCase().trim();
    const defaultAdminPassword = String(process.env.ADMIN_PASSWORD ?? 'admin123');
    await Admin.create({
      email: defaultAdminEmail,
      password_hash: hashPassword(defaultAdminPassword),
      created_at: new Date().toISOString()
    });
  }
}

// Temporary compatibility wrappers to prevent TS errors and breakages in code not yet migrated
export async function getCollection(name) {
  await ensureInitialized();
  return mongoose.connection.db.collection(name);
}

export async function getDb() {
  await ensureInitialized();
  return mongoose.connection.db;
}
