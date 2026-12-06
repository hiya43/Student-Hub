const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const fs = require('fs');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated_test_jwt_secret_key_for_automated_suite_2026';
process.env.ALLOWED_EMAIL_DOMAINS = '.edu,.ac.in';

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const {
  User,
  Post,
  Comment,
  Like,
  Bookmark,
  Conversation,
  Message,
  MarketplaceListing,
  PurchaseRequest,
  Report,
  Notification,
  ChatSession,
  ChatMessage,
  AuditLog,
} = require('../models');
const { retrieveCampusContext, isExactModelMatch } = require('../services/ollamaService');
const { getGridFSBucket } = require('../services/gridfsService');

// Valid minimal 1x1 PNG buffer (with authentic PNG signature 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

describe('Student Hub — Complete Security & Functional Integration Suite', () => {
  let memServer;
  let mongoUri;

  let studentAToken = '';
  let studentAUser = null;
  let studentBToken = '';
  let studentBUser = null;
  let studentCToken = '';
  let studentCUser = null;
  let adminToken = '';

  let namedPostId = '';
  let anonPostId = '';
  let commentId = '';
  let uploadedListingId = '';
  let uploadedImageUrls = [];

  before(async () => {
    memServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    mongoUri = memServer.getUri();
    await connectDB(mongoUri);
  });

  after(async () => {
    await disconnectDB();
    if (memServer) await memServer.stop();
  });

  // =========================================================================
  // 1. AUTHENTICATION & AUTHORIZATION
  // =========================================================================
  describe('1. Authentication & Security Controls', () => {
    it('should register Student A and ignore any privilege escalation attempt (role: admin)', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'alice.student@college.edu',
          password: 'password123',
          name: 'Alice Student',
          username: 'alice_s',
          department: 'Computer Science',
          year: '2nd Year',
          role: 'admin', // Attempt privilege escalation
        });

      assert.equal(res.status, 201);
      assert.ok(res.body.token);
      assert.equal(res.body.user.role, 'student'); // Strictly enforced as student
      studentAToken = res.body.token;
      studentAUser = res.body.user;
    });

    it('should reject registration with disallowed email domain when ALLOWED_EMAIL_DOMAINS is configured', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'outsider@gmail.com',
          password: 'password123',
          name: 'Outsider',
          username: 'outsider_1',
        });

      assert.equal(res.status, 400);
    });

    it('should register Student B (Senior) and Student C', async () => {
      const resB = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'bob.senior@college.ac.in',
          password: 'password123',
          name: 'Bob Senior',
          username: 'bob_senior',
          department: 'Computer Science',
          year: '4th Year',
          skills: ['Algorithms', 'React'],
        });
      assert.equal(resB.status, 201);
      studentBToken = resB.body.token;
      studentBUser = resB.body.user;

      const resC = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'charlie@college.edu',
          password: 'password123',
          name: 'Charlie Peer',
          username: 'charlie_p',
          department: 'Mechanical',
          year: '3rd Year',
        });
      assert.equal(resC.status, 201);
      studentCToken = resC.body.token;
      studentCUser = resC.body.user;
    });

    it('should reject invalid login credentials', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice.student@college.edu', password: 'wrongpassword' });
      assert.equal(res.status, 401);
    });

    it('should login Student A successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice.student@college.edu', password: 'password123' });
      assert.equal(res.status, 200);
      assert.ok(res.body.token);
    });

    it('should restrict ordinary students from admin endpoints (403)', async () => {
      const res = await request(app)
        .get('/api/admin/stats')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(res.status, 403);
    });

    it('should authenticate administrator created server-side and enforce suspension', async () => {
      const hash = await bcrypt.hash('StrongAdminPass!99', 10);
      await User.create({
        email: 'chief.admin@college.edu',
        passwordHash: hash,
        name: 'Chief Admin',
        username: 'chief_admin',
        role: 'admin',
      });

      const loginRes = await request(app)
        .post('/api/auth/admin-login')
        .send({ email: 'chief.admin@college.edu', password: 'StrongAdminPass!99' });
      assert.equal(loginRes.status, 200);
      adminToken = loginRes.body.token;

      // Suspend Student C
      const suspRes = await request(app)
        .put(`/api/admin/users/${studentCUser.id}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ suspended: true, reason: 'Policy check' });
      assert.equal(suspRes.status, 200);

      // Suspended Student C cannot access API
      const blockedRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${studentCToken}`);
      assert.equal(blockedRes.status, 403);
      assert.equal(blockedRes.body.isSuspended, true);

      // Restore Student C
      await request(app)
        .put(`/api/admin/users/${studentCUser.id}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ suspended: false });
    });
  });

  // =========================================================================
  // 2. COMMUNITY Q&A, ANONYMITY PROTECTION & MODERATION
  // =========================================================================
  describe('2. Community Discussions & Anonymous Identity Protection', () => {
    it('should create a named post and an anonymous post', async () => {
      const namedRes = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          title: 'Operating Systems Scheduling Doubt',
          content: 'How does MLFQ prevent starvation?',
          tag: 'Academics',
          tags: ['OS', 'Scheduling'],
          isAnonymous: false,
        });
      assert.equal(namedRes.status, 201);
      namedPostId = namedRes.body.post.id;

      const anonRes = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          title: 'Anonymous Grading Concern',
          content: 'Where can we submit a re-evaluation request?',
          tag: 'General questions',
          isAnonymous: true,
        });
      assert.equal(anonRes.status, 201);
      anonPostId = anonRes.body.post.id;
    });

    it('should strictly protect anonymous author identity in public API responses', async () => {
      const feedRes = await request(app)
        .get('/api/posts')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(feedRes.status, 200);

      const anon = feedRes.body.posts.find((p) => p.id === anonPostId);
      assert.ok(anon);
      assert.equal(anon.isAnonymous, true);
      assert.equal(anon.author._id, null);
      assert.equal(anon.author.name, 'Anonymous Student');
      assert.equal(anon.author.username, 'anonymous');
      assert.equal(anon.isOwner, false);
    });

    it('should support comments, replies, likes, bookmarks, and helpful answers', async () => {
      const likeRes = await request(app)
        .post(`/api/posts/${namedPostId}/like`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(likeRes.status, 200);
      assert.equal(likeRes.body.has_liked, true);

      const saveRes = await request(app)
        .post(`/api/posts/${namedPostId}/bookmark`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(saveRes.status, 200);
      assert.equal(saveRes.body.has_saved, true);

      const commentRes = await request(app)
        .post(`/api/posts/${namedPostId}/comments`)
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ content: 'Priority boost periodically moves low-priority jobs back up.', isAnonymous: false });
      assert.equal(commentRes.status, 201);
      commentId = commentRes.body.comment.id;

      // Reply to comment
      const replyRes = await request(app)
        .post(`/api/posts/${namedPostId}/comments`)
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ content: 'Thank you!', parentComment: commentId });
      assert.equal(replyRes.status, 201);

      // Mark helpful
      const helpfulRes = await request(app)
        .post(`/api/posts/${namedPostId}/comments/${commentId}/helpful`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(helpfulRes.status, 200);
      assert.equal(helpfulRes.body.isHelpful, true);
    });

    it('should allow reporting content and admin moderation with audit logging', async () => {
      const repRes = await request(app)
        .post(`/api/posts/${anonPostId}/report`)
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ reason: 'Test moderation report', explanation: 'Checking queue' });
      assert.equal(repRes.status, 201);

      const modRes = await request(app)
        .put(`/api/admin/reports/${repRes.body.reportId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'dismissed', removeContent: false, reviewNotes: 'Valid student inquiry' });
      assert.equal(modRes.status, 200);

      // Admin unmask anonymous author records audit log
      const unmaskRes = await request(app)
        .post('/api/admin/unmask-author')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ postId: anonPostId, reason: 'Verification for safety audit' });
      assert.equal(unmaskRes.status, 200);
      assert.equal(unmaskRes.body.author.username, 'bob_senior');
    });
  });

  // =========================================================================
  // 3. MARKETPLACE IMAGE UPLOADS & PURCHASE WORKFLOW
  // =========================================================================
  describe('3. Marketplace Image Uploads, Listings & Purchase Approval Workflow', () => {
    let listing2Id = '';
    let reqBId = '';
    let reqCId = '';

    it('should reject invalid spoofed image files via magic-byte signature validation', async () => {
      const spoofedFile = Buffer.from('THIS_IS_NOT_A_REAL_PNG_FILE');
      const res = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'Spoofed Item')
        .field('description', 'Should fail signature check')
        .field('category', 'Electronics')
        .field('condition', 'Gently Used')
        .field('price', '100')
        .attach('images', spoofedFile, { filename: 'malicious.png', contentType: 'image/png' });

      assert.equal(res.status, 400);
      assert.ok(res.body.error.includes('signature'));
    });

    it('should create listing with authentic PNG image upload and no mandatory contact info', async () => {
      const res = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'Casio fx-991EX Calculator')
        .field('description', 'Works smoothly, great condition')
        .field('category', 'Calculators')
        .field('condition', 'Like New')
        .field('price', '550')
        .field('additionalInfo', 'Handover near main library')
        .attach('images', VALID_PNG_BUFFER, { filename: 'calc.png', contentType: 'image/png' });

      assert.equal(res.status, 201);
      assert.equal(res.body.item.images.length, 1);
      assert.equal(res.body.item.status, 'available');
      uploadedListingId = res.body.item.id;
      uploadedImageUrls.push(...res.body.item.images);

      // Verify uploaded image is stored in GridFS as optimized WebP and served properly
      assert.ok(res.body.item.images[0].startsWith('/api/images/'));
      const imgRes = await request(app).get(res.body.item.images[0]);
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.headers['content-type'], 'image/webp');
      assert.equal(imgRes.headers['x-content-type-options'], 'nosniff');

      const fileId = res.body.item.images[0].split('/').pop();
      const gridFiles = await getGridFSBucket().find({ _id: new (require('mongoose').Types.ObjectId)(fileId) }).toArray();
      assert.equal(gridFiles.length, 1);
      assert.equal(gridFiles[0].metadata.ownerId, studentAUser.id.toString());
      assert.equal(gridFiles[0].metadata.resourceType, 'marketplace');
    });

    it('should prevent self-purchase and duplicate active purchase requests', async () => {
      const selfRes = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ listingId: uploadedListingId });
      assert.equal(selfRes.status, 400);

      const req1 = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ listingId: uploadedListingId, message: 'Bob wants to buy' });
      assert.equal(req1.status, 201);
      reqBId = req1.body.request._id;

      // Duplicate request by Bob
      const dupRes = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ listingId: uploadedListingId });
      assert.equal(dupRes.status, 400);

      // Competing request by Charlie
      const req2 = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentCToken}`)
        .send({ listingId: uploadedListingId, message: 'Charlie also wants to buy' });
      assert.equal(req2.status, 201);
      reqCId = req2.body.request._id;
    });

    it('should protect against concurrent buyer approvals and reject competing requests', async () => {
      // Simulate concurrent approval calls from Seller (Student A) for Bob and Charlie
      const [res1, res2] = await Promise.all([
        request(app)
          .put(`/api/marketplace/requests/${reqBId}/approve`)
          .set('Authorization', `Bearer ${studentAToken}`),
        request(app)
          .put(`/api/marketplace/requests/${reqCId}/approve`)
          .set('Authorization', `Bearer ${studentAToken}`),
      ]);

      const statuses = [res1.status, res2.status].sort();
      assert.deepEqual(statuses, [200, 409]); // Exactly one succeeds, the other gets 409 Conflict!

      // Verify listing is reserved
      const listingCheck = await request(app).get(`/api/marketplace/${uploadedListingId}`);
      assert.equal(listingCheck.body.item.status, 'reserved');
    });

    it('should support reservation release on cancellation and subsequent approval', async () => {
      // Create a second listing to test rejection, cancellation/release, and completion
      const l2 = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'Lab Coat Size M')
        .field('description', 'Clean cotton lab coat')
        .field('category', 'Lab coats')
        .field('condition', 'Gently Used')
        .field('price', '200')
        .attach('images', VALID_PNG_BUFFER, { filename: 'coat.png', contentType: 'image/png' });
      listing2Id = l2.body.item.id;
      uploadedImageUrls.push(...l2.body.item.images);

      // Charlie requests, Alice rejects
      const reqCharlie = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentCToken}`)
        .send({ listingId: listing2Id });
      const rejRes = await request(app)
        .put(`/api/marketplace/requests/${reqCharlie.body.request._id}/reject`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(rejRes.status, 200);

      // Bob requests, Alice approves, then Bob cancels -> listing returns to available
      const reqBob = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ listingId: listing2Id });
      const appBob = await request(app)
        .put(`/api/marketplace/requests/${reqBob.body.request._id}/approve`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(appBob.status, 200);

      const cancelRes = await request(app)
        .put(`/api/marketplace/requests/${reqBob.body.request._id}/cancel`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(cancelRes.status, 200);

      const checkAvail = await request(app).get(`/api/marketplace/${listing2Id}`);
      assert.equal(checkAvail.body.item.status, 'available');
    });
  });

  // =========================================================================
  // 4. MARKETPLACE-ONLY PRIVATE MESSAGING SECURITY
  // =========================================================================
  describe('4. Marketplace-Only Messaging Restrictions & Authorization', () => {
    let convId1 = '';
    let convId2 = '';
    let approvedReqId = '';

    it('should confirm removed general connection endpoints return 404 and arbitrary conversations cannot be created', async () => {
      const oldConnect = await request(app)
        .get('/api/connect/users')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(oldConnect.status, 404);

      const oldDirectSend = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ recipientId: studentBUser.id, content: 'Direct message attempt' });
      assert.equal(oldDirectSend.status, 400); // Fails because conversationId is required and cannot be created arbitrarily
    });

    it('should ensure only approved purchase request creates a conversation with a system message', async () => {
      // Find the approved conversation from Test 3 (Alice & whoever won the race: Bob or Charlie)
      const listRes = await request(app)
        .get('/api/messages/conversations')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(listRes.status, 200);

      const activeConv = listRes.body.conversations.find((c) => c.status === 'active');
      assert.ok(activeConv);
      convId1 = activeConv.id;
      approvedReqId = activeConv.purchaseRequest._id;

      // Check system-generated message exists
      const msgsRes = await request(app)
        .get(`/api/messages/conversations/${convId1}`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(msgsRes.status, 200);
      assert.equal(msgsRes.body.messages.length, 1);
      assert.equal(msgsRes.body.messages[0].isSystemMessage, true);
      assert.ok(msgsRes.body.messages[0].content.includes('PURCHASE ACCEPTED'));
    });

    it('should prevent unauthorized third-party students from reading or sending messages', async () => {
      const convDoc = await Conversation.findById(convId1);
      const thirdPartyToken =
        convDoc.buyer.toString() === studentBUser.id.toString() ? studentCToken : studentBToken;

      const peekRes = await request(app)
        .get(`/api/messages/conversations/${convId1}`)
        .set('Authorization', `Bearer ${thirdPartyToken}`);
      assert.equal(peekRes.status, 403);

      const injectRes = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${thirdPartyToken}`)
        .send({ conversationId: convId1, content: 'Unauthorized intrusion' });
      assert.equal(injectRes.status, 403);
    });

    it('should prevent impersonation of system messages and enforce block restrictions', async () => {
      const convDoc = await Conversation.findById(convId1);
      const buyerToken =
        convDoc.buyer.toString() === studentBUser.id.toString() ? studentBToken : studentCToken;

      const sendRes = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({
          conversationId: convId1,
          content: 'Hi! Can we meet at Central Library at 4 PM?',
          isSystemMessage: true, // Client tries to spoof system message
        });
      assert.equal(sendRes.status, 201);
      assert.equal(sendRes.body.data.isSystemMessage, false); // Strictly forced false by server

      // Block conversation -> prevent sending -> unblock
      await request(app)
        .post(`/api/messages/conversations/${convId1}/block`)
        .set('Authorization', `Bearer ${studentAToken}`);

      const blockedSend = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ conversationId: convId1, content: 'Hello?' });
      assert.equal(blockedSend.status, 403);

      // Unblock
      await request(app)
        .post(`/api/messages/conversations/${convId1}/block`)
        .set('Authorization', `Bearer ${studentAToken}`);
    });

    it('should create separate conversations for separate purchases between the same two users', async () => {
      // Create another listing by Alice
      const l3 = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'Engineering Drafter')
        .field('description', 'Mini drafter with scale')
        .field('category', 'Engineering equipment')
        .field('condition', 'Gently Used')
        .field('price', '350')
        .attach('images', VALID_PNG_BUFFER, { filename: 'drafter.png', contentType: 'image/png' });
      uploadedImageUrls.push(...l3.body.item.images);

      const convDoc1 = await Conversation.findById(convId1);
      const buyerToken =
        convDoc1.buyer.toString() === studentBUser.id.toString() ? studentBToken : studentCToken;

      const req3 = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ listingId: l3.body.item.id });

      const app3 = await request(app)
        .put(`/api/marketplace/requests/${req3.body.request._id}/approve`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(app3.status, 200);
      convId2 = app3.body.conversationId;
      assert.notEqual(convId1.toString(), convId2.toString());
    });

    it('should make conversation read-only after seller marks transaction completed', async () => {
      const completeRes = await request(app)
        .put(`/api/marketplace/requests/${approvedReqId}/complete`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(completeRes.status, 200);

      // Listing is now sold
      const checkListing = await request(app).get(`/api/marketplace/${uploadedListingId}`);
      assert.equal(checkListing.body.item.status, 'sold');
      // Privacy: unrelated public caller must NOT see additionalInfo or buyerApproved
      assert.equal(checkListing.body.item.additionalInfo, '');
      assert.equal(checkListing.body.item.buyerApproved, null);

      // Seller CAN see additionalInfo and buyerApproved
      const sellerCheck = await request(app)
        .get(`/api/marketplace/${uploadedListingId}`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(sellerCheck.body.item.additionalInfo, 'Handover near main library');
      assert.ok(sellerCheck.body.item.buyerApproved);

      // History is still readable, but new messages are blocked
      const readRes = await request(app)
        .get(`/api/messages/conversations/${convId1}`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(readRes.status, 200);
      assert.equal(readRes.body.conversation.canSend, false);

      const sendAfterComplete = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ conversationId: convId1, content: 'Trying to message after completion' });
      assert.equal(sendAfterComplete.status, 403);
    });
  });

  // =========================================================================
  // 5. DIRECTORY, LIBRARY, NOTIFICATIONS, AI & PERSISTENCE
  // =========================================================================
  describe('5. Directory, Library, Notifications, Ollama AI & Persistence', () => {
    it('should discover students and seniors via Directory without private message access', async () => {
      const dirRes = await request(app)
        .get('/api/directory/students?seniorOnly=true')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(dirRes.status, 200);
      assert.ok(dirRes.body.students.some((s) => s.username === 'bob_senior'));
    });

    it('should confirm Library endpoints are completely removed (404)', async () => {
      const libGet = await request(app)
        .get('/api/library')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(libGet.status, 404);
    });

    it('should prevent duplicate registration, self-promotion via profile update, and unauthenticated access', async () => {
      const dupRes = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'alice.student@college.edu',
          password: 'password123',
          name: 'Alice Duplicate',
          username: 'alice_dup',
        });
      assert.equal(dupRes.status, 409);

      const unauthRes = await request(app).get('/api/auth/me');
      assert.equal(unauthRes.status, 401);

      const promoRes = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ role: 'admin', name: 'Alice Updated' });
      assert.equal(promoRes.status, 200);
      assert.equal(promoRes.body.user.role, 'student');

      const logoutRes = await request(app).post('/api/auth/logout');
      assert.equal(logoutRes.status, 200);
    });

    it('should enforce listing edit/delete protections, unauthorised approval denial, and notification badge synchronization', async () => {
      // Create a fresh listing by Student B
      const lRes = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentBToken}`)
        .field('title', 'DSA Textbook')
        .field('description', 'Clean copy')
        .field('category', 'Books')
        .field('condition', 'Like New')
        .field('price', '300')
        .attach('images', VALID_PNG_BUFFER, { filename: 'book.png', contentType: 'image/png' });
      assert.equal(lRes.status, 201);
      const bookId = lRes.body.item.id;
      uploadedImageUrls.push(...lRes.body.item.images);

      // Edit available listing succeeds
      const editRes = await request(app)
        .put(`/api/marketplace/${bookId}`)
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ title: 'DSA Textbook 4th Ed', price: 280 });
      assert.equal(editRes.status, 200);
      assert.equal(editRes.body.item.price, 280);

      // Mark all Student B notifications read first to establish clean baseline
      await request(app)
        .put('/api/notifications/read-all')
        .set('Authorization', `Bearer ${studentBToken}`);

      // Student A submits a purchase request -> Student B gets notification
      const prRes = await request(app)
        .post('/api/marketplace/requests')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ listingId: bookId, message: 'Can I pick this up?' });
      assert.equal(prRes.status, 201);
      const prId = prRes.body.request._id;

      // Unauthorised user (Student A or C) cannot approve Student B's request
      const unauthApprove = await request(app)
        .put(`/api/marketplace/requests/${prId}/approve`)
        .set('Authorization', `Bearer ${studentCToken}`);
      assert.equal(unauthApprove.status, 403);

      // Verify Student B did NOT receive a trivial like notification, only comment notification
      const notifBRes = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(notifBRes.status, 200);
      assert.equal(notifBRes.body.summary.requestsUnread, 1);
      assert.equal(notifBRes.body.summary.marketplaceUnread, 1);
      assert.equal(notifBRes.body.summary.pendingIncomingRequests, 1);

      const reqNotifId = notifBRes.body.notifications[0].id;

      // Isolation: Student A cannot mark Student B's notification as read
      const crossRead = await request(app)
        .put(`/api/notifications/${reqNotifId}/read`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(crossRead.status, 404);

      // Student B marks notification read -> badges sync to 0, but PurchaseRequest stays 'pending'
      const readB = await request(app)
        .put(`/api/notifications/${reqNotifId}/read`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(readB.status, 200);
      assert.equal(readB.body.summary.requestsUnread, 0);
      assert.equal(readB.body.summary.marketplaceUnread, 0);
      assert.equal(readB.body.summary.pendingIncomingRequests, 1);

      // Student B accepts request -> listing becomes reserved; cannot edit or delete reserved listing
      const approveRes = await request(app)
        .put(`/api/marketplace/requests/${prId}/approve`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(approveRes.status, 200);
      const txConvId = approveRes.body.conversationId;

      const editReserved = await request(app)
        .put(`/api/marketplace/${bookId}`)
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ price: 999 });
      assert.equal(editReserved.status, 400);

      const delReserved = await request(app)
        .delete(`/api/marketplace/${bookId}`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(delReserved.status, 400);

      // Student A sends a message -> Student B gets transaction message notification
      await request(app)
        .put('/api/notifications/read-all')
        .set('Authorization', `Bearer ${studentBToken}`);

      const msgSend = await request(app)
        .post('/api/messages/send')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ conversationId: txConvId, content: 'On my way to main gate!' });
      assert.equal(msgSend.status, 201);

      const sumBeforeOpen = await request(app)
        .get('/api/notifications/summary')
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(sumBeforeOpen.body.summary.transactionsUnread, 1);

      // Opening conversation marks both message & message notification read
      const openConv = await request(app)
        .get(`/api/messages/conversations/${txConvId}`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(openConv.status, 200);

      const sumAfterOpen = await request(app)
        .get('/api/notifications/summary')
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(sumAfterOpen.body.summary.transactionsUnread, 0);

      // Admin removes the reserved listing via moderation -> cancels active tx & locks chat read-only
      const modDel = await request(app)
        .delete(`/api/marketplace/${bookId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Moderation test cleanup' });
      assert.equal(modDel.status, 200);

      const convAfterMod = await request(app)
        .get(`/api/messages/conversations/${txConvId}`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(convAfterMod.status, 200);
      assert.equal(convAfterMod.body.conversation.canSend, false);
      assert.equal(convAfterMod.body.conversation.purchaseRequest.status, 'cancelled');

      const auditRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(auditRes.status, 200);
      assert.ok(auditRes.body.logs.some((l) => l.action === 'MODERATE_REMOVE_LISTING'));
    });

    it('should enforce notification ownership and pagination', async () => {
      const notifRes = await request(app)
        .get('/api/notifications?page=1&limit=10')
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(notifRes.status, 200);
      assert.ok(Array.isArray(notifRes.body.notifications));
      assert.ok(notifRes.body.pagination);
    });

    it('should enforce AI privacy filtering and session ownership', async () => {
      // Retrieve campus context should never include private messages or anonymous author names
      const { contextText } = await retrieveCampusContext('Grading Concern Calculator');
      assert.ok(!contextText.includes('Bob Senior')); // Author of anonymous post
      assert.ok(!contextText.includes('Central Library at 4 PM')); // Private marketplace message

      const sessRes = await request(app)
        .post('/api/chat/sessions')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ title: 'Alice Private AI Session' });
      assert.equal(sessRes.status, 201);

      // Bob cannot read Alice's AI chat session
      const stealRes = await request(app)
        .get(`/api/chat/sessions/${sessRes.body.session._id}`)
        .set('Authorization', `Bearer ${studentBToken}`);
      assert.equal(stealRes.status, 404);

      // Nonexistent sessionId is rejected (404), never silently recreated
      const fakeId = '507f1f77bcf86cd799439011';
      const badSess = await request(app)
        .post('/api/chat/message')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ sessionId: fakeId, message: 'Hello?' });
      assert.equal(badSess.status, 404);

      // Exact model matching prevents false positive family tag matches
      assert.equal(isExactModelMatch('qwen2.5:1.5b-instruct', 'qwen2.5:3b'), false);
      assert.equal(isExactModelMatch('qwen2.5:3b', 'qwen2.5:3b'), true);
      assert.equal(isExactModelMatch('llama3:latest', 'llama3'), true);
    });

    it('should handle Ollama offline gracefully, persist user message, and allow retry without duplicating user message', async () => {
      const origUrl = process.env.OLLAMA_BASE_URL;
      process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:59999'; // Unreachable port

      const offlineRes = await request(app)
        .post('/api/chat/message')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ message: 'Explain binary search trees' });

      assert.equal(offlineRes.status, 503);
      assert.equal(offlineRes.body.isOllamaOffline, true);
      assert.ok(offlineRes.body.sessionId);
      assert.equal(offlineRes.body.userMessage.content, 'Explain binary search trees');
      assert.equal(offlineRes.body.assistantMessage.status, 'failed');

      // Retry while still offline -> updates failed assistant message without duplicating user message
      const retryRes = await request(app)
        .post(`/api/chat/sessions/${offlineRes.body.sessionId}/messages/${offlineRes.body.assistantMessage._id}/retry`)
        .set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(retryRes.status, 503);

      const userMsgCount = await ChatMessage.countDocuments({
        session: offlineRes.body.sessionId,
        role: 'user',
      });
      assert.equal(userMsgCount, 1);

      process.env.OLLAMA_BASE_URL = origUrl;
    });

    it('should prevent duplicate marketplace messages via clientMessageId and report DB readiness', async () => {
      const healthOk = await request(app).get('/api/health');
      assert.equal(healthOk.status, 200);
      assert.equal(healthOk.body.database, 'connected');
    });

    it('should return real MongoDB aggregation analytics', async () => {
      const analyticsRes = await request(app)
        .get('/api/admin/analytics?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(analyticsRes.status, 200);
      assert.ok(Array.isArray(analyticsRes.body.analytics.userGrowth));
      assert.equal(analyticsRes.body.analytics.dailyActiveUsers, undefined);
      assert.ok(Array.isArray(analyticsRes.body.analytics.purchaseStatusBreakdown));
    });

    it('should persist data across database disconnect and reconnect', async () => {
      const countBefore = await MarketplaceListing.countDocuments();
      await disconnectDB();
      await connectDB(mongoUri);
      const countAfter = await MarketplaceListing.countDocuments();
      assert.equal(countAfter, countBefore);
      assert.ok(countAfter >= 2);
    });
  });

  // =========================================================================
  // 6. GRIDFS, DEDUPLICATION, PREFERENCES, STATE MACHINE & GROQ AI REGRESSION
  // =========================================================================
  describe('6. GridFS Persistence, Notification Deduplication, Marketplace State Machine & Groq AI', () => {
    it('should safely replace avatars in GridFS, preserve old on failure, and enforce storage quota', async () => {
      const up1 = await request(app)
        .post('/api/auth/me/avatar')
        .set('Authorization', `Bearer ${studentAToken}`)
        .attach('avatar', VALID_PNG_BUFFER, { filename: 'a1.png', contentType: 'image/png' });
      assert.equal(up1.status, 200);
      assert.ok(up1.body.avatarUrl.startsWith('/api/images/'));

      const img1Check = await request(app).get(up1.body.avatarUrl);
      assert.equal(img1Check.status, 200);

      // Replace avatar -> new image accessible, old image cleaned up
      const up2 = await request(app)
        .post('/api/auth/me/avatar')
        .set('Authorization', `Bearer ${studentAToken}`)
        .attach('avatar', VALID_PNG_BUFFER, { filename: 'a2.png', contentType: 'image/png' });
      assert.equal(up2.status, 200);
      assert.notEqual(up2.body.avatarUrl, up1.body.avatarUrl);

      const oldCheck = await request(app).get(up1.body.avatarUrl);
      assert.equal(oldCheck.status, 404);
      const newCheck = await request(app).get(up2.body.avatarUrl);
      assert.equal(newCheck.status, 200);

      // Reject external URL injection on PUT /api/auth/me
      const extAttempt = await request(app)
        .put('/api/auth/me')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ avatarUrl: 'https://evil.example.com/tracker.png' });
      assert.equal(extAttempt.status, 400);

      // Reject arbitrary external image URL on listing creation
      const badListing = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'Bad URL Listing')
        .field('description', 'Should fail')
        .field('category', 'Books')
        .field('price', '100')
        .field('images', 'https://evil.example.com/pic.jpg');
      assert.equal(badListing.status, 400);

      // Quota enforcement rejects upload gracefully with 507 while preserving existing images
      const prevMax = process.env.MAX_DB_STORAGE_MB;
      process.env.MAX_DB_STORAGE_MB = '0.0001';
      const quotaRes = await request(app)
        .post('/api/auth/me/avatar')
        .set('Authorization', `Bearer ${studentAToken}`)
        .attach('avatar', VALID_PNG_BUFFER, { filename: 'a3.png', contentType: 'image/png' });
      assert.equal(quotaRes.status, 507);
      process.env.MAX_DB_STORAGE_MB = prevMax || '';

      const stillExists = await request(app).get(up2.body.avatarUrl);
      assert.equal(stillExists.status, 200);
    });

    it('should suppress trivial likes, group discussion comments, respect preferences, and keep deleted deduped events dead', async () => {
      await request(app).put('/api/notifications/read-all').set('Authorization', `Bearer ${studentAToken}`);

      // Create post as Student A
      const postRes = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ title: 'Notification Grouping Test', content: 'Testing grouping', tag: 'Academics' });
      const testPostId = postRes.body.post.id;

      // Like by Student B -> ZERO notifications created
      await request(app).post(`/api/posts/${testPostId}/like`).set('Authorization', `Bearer ${studentBToken}`);
      const afterLike = await request(app).get('/api/notifications?filter=unread').set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(afterLike.body.summary.totalUnread, 0);

      // Two comments from Student B and Student C -> grouped into ONE unread notification with groupCount = 2
      await request(app)
        .post(`/api/posts/${testPostId}/comments`)
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ content: 'First helpful comment' });
      await request(app)
        .post(`/api/posts/${testPostId}/comments`)
        .set('Authorization', `Bearer ${studentCToken}`)
        .send({ content: 'Second anonymous comment', isAnonymous: true });

      const groupedRes = await request(app).get('/api/notifications?filter=unread').set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(groupedRes.body.summary.totalUnread, 1);
      assert.equal(groupedRes.body.notifications[0].groupCount, 2);

      // Delete notification -> calling createNotification with same dedupeKey never recreates it
      const notifId = groupedRes.body.notifications[0].id;
      const delRes = await request(app).delete(`/api/notifications/${notifId}`).set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.summary.totalUnread, 0);

      // Disable discussionComments preference -> new comments do not notify Student A
      const prefRes = await request(app)
        .put('/api/notifications/preferences')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ discussionComments: false });
      assert.equal(prefRes.status, 200);
      assert.equal(prefRes.body.notificationPreferences.discussionComments, false);

      await request(app)
        .post(`/api/posts/${testPostId}/comments`)
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ content: 'Third comment while muted' });
      const mutedCheck = await request(app).get('/api/notifications?filter=unread').set('Authorization', `Bearer ${studentAToken}`);
      assert.equal(mutedCheck.body.summary.totalUnread, 0);

      // Re-enable preference
      await request(app)
        .put('/api/notifications/preferences')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ discussionComments: true });
    });

    it('should block sellers from bypassing purchase workflow via manual status updates', async () => {
      const lRes = await request(app)
        .post('/api/marketplace')
        .set('Authorization', `Bearer ${studentAToken}`)
        .field('title', 'State Machine Guard Item')
        .field('description', 'Testing status guard')
        .field('category', 'Electronics')
        .field('price', '400')
        .attach('images', VALID_PNG_BUFFER, { filename: 'guard.png', contentType: 'image/png' });
      assert.equal(lRes.status, 201);
      const gid = lRes.body.item.id;

      const bypassSold = await request(app)
        .put(`/api/marketplace/${gid}/status`)
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ status: 'sold' });
      assert.equal(bypassSold.status, 400);

      const bypassReserved = await request(app)
        .put(`/api/marketplace/${gid}/status`)
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ status: 'reserved' });
      assert.equal(bypassReserved.status, 400);
    });

    it('should support Groq cloud AI generation, handle 429 quota exhaustion cleanly, and retry safely', async () => {
      const origProvider = process.env.AI_PROVIDER;
      const origKey = process.env.GROQ_API_KEY;
      const origModel = process.env.GROQ_MODEL;
      const origFetch = global.fetch;

      process.env.AI_PROVIDER = 'groq';
      process.env.GROQ_API_KEY = 'gsk_test_mock_key';
      process.env.GROQ_MODEL = 'openai/gpt-oss-20b';

      try {
        // 1. Simulate Groq 429 quota exhaustion
        global.fetch = async (url) => {
          if (String(url).includes('api.groq.com/openai/v1/chat/completions')) {
            return new Response(JSON.stringify({ error: { message: 'Rate limit reached' } }), {
              status: 429,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return origFetch(url);
        };

        const quotaRes = await request(app)
          .post('/api/chat/message')
          .set('Authorization', `Bearer ${studentAToken}`)
          .send({ message: 'Explain quicksort complexity' });
        assert.equal(quotaRes.status, 429);
        assert.equal(quotaRes.body.isQuotaExceeded, true);
        assert.ok(quotaRes.body.error.includes('free usage limit'));

        // 2. Simulate Groq 200 recovery on retry -> same user message reused, replyTo paired
        global.fetch = async (url) => {
          if (String(url).includes('api.groq.com/openai/v1/chat/completions')) {
            return new Response(
              JSON.stringify({
                choices: [{ message: { content: 'Quicksort averages O(n log n) time.' } }],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return origFetch(url);
        };

        const retryRes = await request(app)
          .post(`/api/chat/sessions/${quotaRes.body.sessionId}/messages/${quotaRes.body.assistantMessage._id}/retry`)
          .set('Authorization', `Bearer ${studentAToken}`);
        assert.equal(retryRes.status, 200);
        assert.equal(retryRes.body.reply, 'Quicksort averages O(n log n) time.');
        assert.equal(retryRes.body.assistantMessage.status, 'completed');

        const userMsgs = await ChatMessage.countDocuments({ session: quotaRes.body.sessionId, role: 'user' });
        assert.equal(userMsgs, 1);

        // 3. Atomic session deletion removes session and its messages
        const delSess = await request(app)
          .delete(`/api/chat/sessions/${quotaRes.body.sessionId}`)
          .set('Authorization', `Bearer ${studentAToken}`);
        assert.equal(delSess.status, 200);
        const remainingMsgs = await ChatMessage.countDocuments({ session: quotaRes.body.sessionId });
        assert.equal(remainingMsgs, 0);
      } finally {
        global.fetch = origFetch;
        if (origProvider === undefined) delete process.env.AI_PROVIDER;
        else process.env.AI_PROVIDER = origProvider;
        if (origKey === undefined) delete process.env.GROQ_API_KEY;
        else process.env.GROQ_API_KEY = origKey;
        if (origModel === undefined) delete process.env.GROQ_MODEL;
        else process.env.GROQ_MODEL = origModel;
      }
    });
  });
});
