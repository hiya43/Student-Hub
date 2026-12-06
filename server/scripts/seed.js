const path = require('path');
const fs = require('fs');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath, override: false });
}

if (process.env.DNS_SERVERS && process.env.DNS_SERVERS.trim()) {
  const servers = process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean);
  if (servers.length > 0) require('dns').setServers(servers);
}

const bcrypt = require('bcryptjs');
const { ensureEnvConfig } = require('../utils/ensureEnv');
const { connectDB, disconnectDB } = require('../config/db');
const {
  User,
  Post,
  Comment,
  Like,
  Bookmark,
  MarketplaceListing,
  PurchaseRequest,
  Report,
  Notification,
} = require('../models');

const SALT_ROUNDS = 10;

async function upsertStudent(data) {
  let user = await User.findOne({ email: data.email });
  if (!user) {
    user = await User.create(data);
  }
  return user;
}

async function seed() {
  ensureEnvConfig();
  console.log('[Seed] Connecting to MongoDB...');
  await connectDB();

  console.log('[Seed] Creating idempotent sample student accounts...');
  const studentHash = await bcrypt.hash('StudentPass!2026', SALT_ROUNDS);

  const rahul = await upsertStudent({
    email: 'rahul.sharma@college.edu',
    passwordHash: studentHash,
    name: 'Rahul Sharma',
    username: 'rahul_sharma',
    role: 'student',
    department: 'Computer Science',
    year: '3rd Year',
    bio: 'Passionate about distributed systems, DSA, and open-source contributions.',
    skills: ['C++', 'React', 'Node.js', 'Algorithms'],
    interests: ['Hackathons', 'Competitive Programming', 'Badminton'],
  });

  const priya = await upsertStudent({
    email: 'priya.patel@college.edu',
    passwordHash: studentHash,
    name: 'Priya Patel',
    username: 'priya_patel',
    role: 'student',
    department: 'Electronics',
    year: '2nd Year',
    bio: 'Robotics enthusiast and circuit designer. Looking for teammates for TechFest.',
    skills: ['Embedded C', 'Arduino', 'Python', 'PCB Design'],
    interests: ['Robotics', 'IoT', 'Music'],
  });

  const amit = await upsertStudent({
    email: 'amit.kumar@college.ac.in',
    passwordHash: studentHash,
    name: 'Amit Kumar',
    username: 'amit_kumar',
    role: 'student',
    department: 'Mechanical',
    year: '4th Year',
    bio: 'Senior final year student. CAD modeler and formula student team lead.',
    skills: ['SolidWorks', 'Ansys', 'Manufacturing', 'Automotive'],
    interests: ['Formula Student', 'Career Guidance', 'Basketball'],
  });

  const ananya = await upsertStudent({
    email: 'ananya.singh@college.edu',
    passwordHash: studentHash,
    name: 'Ananya Singh',
    username: 'ananya_s',
    role: 'student',
    department: 'Computer Science',
    year: '4th Year',
    bio: 'Senior mentor happy to review resumes and answer placement questions on the Q&A forum.',
    skills: ['Java', 'System Design', 'Cloud Architecture', 'Python'],
    interests: ['Placements', 'Mentorship', 'Women in Tech'],
  });

  const existingPosts = await Post.countDocuments();
  if (existingPosts === 0) {
    console.log('[Seed] Creating sample discussions, comments, likes, and bookmarks...');
    const post1 = await Post.create({
      author: rahul._id,
      title: 'How to prepare for Google Summer of Code (GSoC)?',
      content: 'Can seniors who cracked GSoC share advice on choosing organizations and writing a standout proposal?',
      tag: 'Internships',
      tags: ['GSoC', 'OpenSource', 'Career'],
      isAnonymous: false,
      likeCount: 3,
      commentCount: 2,
      bookmarkCount: 2,
    });

    const post2 = await Post.create({
      author: priya._id,
      title: 'TechFest RoboWars Registration Deadline',
      content: 'Robotics Club is hosting RoboWars next month! Registration closes this Friday on the college portal.',
      tag: 'College events',
      tags: ['TechFest', 'Robotics', 'Competition'],
      isAnonymous: false,
      likeCount: 2,
      commentCount: 1,
    });

    const post3 = await Post.create({
      author: amit._id,
      title: 'Advice on branch change cutoff after 1st year',
      content: 'Is it feasible to switch from Mechanical to CSE with an 8.9 CGPA? Has anyone gone through the review process?',
      tag: 'Academics',
      tags: ['BranchTransfer', 'Academics', 'CGPA'],
      isAnonymous: true,
      likeCount: 1,
      commentCount: 1,
      isResolved: true,
    });

    const c1 = await Comment.create({
      post: post1._id,
      author: ananya._id,
      content: 'Start early by making small PRs (fixing docs, good first issues). Mentors prioritize consistency.',
      isHelpful: true,
    });
    post1.helpfulAnswerId = c1._id;
    post1.isResolved = true;
    await post1.save();

    await Comment.create({
      post: post1._id,
      author: rahul._id,
      content: 'Thanks a lot! That clarifies how to pick an org.',
      parentComment: c1._id,
    });

    await Comment.create({
      post: post2._id,
      author: amit._id,
      content: 'Mechanical department team registered two bots! See you there.',
    });

    await Comment.create({
      post: post3._id,
      author: rahul._id,
      content: 'Cutoff last year for CSE transfer was 8.85 CGPA. Apply before the semester break ends.',
      isHelpful: true,
    });

    await Like.create({ user: priya._id, post: post1._id });
    await Like.create({ user: amit._id, post: post1._id });
    await Like.create({ user: ananya._id, post: post1._id });
    await Bookmark.create({ user: rahul._id, post: post1._id });
    await Bookmark.create({ user: priya._id, post: post1._id });

    await Report.create({
      reporter: priya._id,
      contentType: 'post',
      contentId: post2._id,
      reason: 'Duplicate event announcement',
      explanation: 'Another club posted a similar announcement earlier.',
      status: 'pending',
    });

    await Notification.create({
      recipient: rahul._id,
      sender: ananya._id,
      type: 'comment',
      title: 'New Answer on your question',
      message: 'Ananya Singh answered your question about GSoC.',
      link: `/app/discussions?post=${post1._id}`,
    });
  }

  const existingListings = await MarketplaceListing.countDocuments();
  if (existingListings === 0) {
    console.log('[Seed] Creating sample Marketplace listings and purchase request...');
    const calcListing = await MarketplaceListing.create({
      seller: amit._id,
      title: 'Casio fx-991EX ClassWiz Scientific Calculator',
      description: 'Original Casio fx-991EX in like-new condition. Solar powered, matrices and equation solver included.',
      category: 'Calculators',
      condition: 'Like New',
      price: 650,
      images: ['/uploads/sample-calculator.jpg'],
      additionalInfo: 'Includes protective slide cover. Handover near Mechanical Block or Library.',
      status: 'available',
    });

    await MarketplaceListing.create({
      seller: priya._id,
      title: 'Chemistry Lab Coat (Size M) + Safety Goggles',
      description: 'Standard white cotton lab coat with college crest. Clean and freshly washed.',
      category: 'Lab coats',
      condition: 'Gently Used',
      price: 250,
      images: ['/uploads/sample-lab-coat.jpg'],
      additionalInfo: 'Available after afternoon labs.',
      status: 'available',
    });

    await PurchaseRequest.create({
      listing: calcListing._id,
      buyer: rahul._id,
      seller: amit._id,
      message: 'Hey Amit! Need this for numerical methods lab. Would love to pick it up this week.',
      status: 'pending',
    });

    await Notification.create({
      recipient: amit._id,
      sender: rahul._id,
      type: 'purchase_request',
      title: 'New Purchase Request',
      message: 'Rahul Sharma requested to buy your Casio fx-991EX Calculator.',
      link: '/app/marketplace?tab=requests',
    });
  }

  console.log('\n✅ Idempotent database seed finished successfully!');
  console.log('ℹ️  Use "npm run create-admin" to create an administrator account securely.');
  await disconnectDB();
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Error:', err);
      process.exit(1);
    });
}

module.exports = seed;
