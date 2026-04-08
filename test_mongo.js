import mongoose from 'mongoose';
const uri = 'mongodb+srv://krahidul869_db_user:O1GVGwF10mCbAa6P@cluster0.pgtu19p.mongodb.net/?appName=Cluster0';

async function test() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, family: 4 });
    console.log('Successfully connected!');
    process.exit(0);
  } catch (err) {
    console.error('Connection failed:', err.message);
    process.exit(1);
  }
}
test();
