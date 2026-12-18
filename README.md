# ConnectHub

ConnectHub is a full-stack social media web application built with **Node.js**, **Express**, **MySQL**, and **Vanilla JavaScript / HTML / CSS**. It features JWT authentication, Following & Explore feeds, image uploads, likes, inline comments, user profiles with follow lists, user search, real-time notification polling, and light/dark mode.

## Features

- **Authentication**: Register and sign in with username or email, bcrypt password hashing, and JWT-based sessions.
- **Home Feed**: Switch between **Following** and **Explore** feeds, create text + photo posts with live image preview, edit/delete your own posts, like posts, and add/delete inline comments.
- **User Profiles**: View any user's profile (`profile.html?username=...`), follow/unfollow users, browse a responsive 3-column post grid with a post detail modal, inspect Followers/Following modals, and edit your own profile (name, username, bio, and avatar upload).
- **Search**: Debounced user search by username or full name with instant follow/unfollow actions.
- **Notifications**: Header notifications panel with unread badge and background polling for likes, comments, and new followers.
- **Responsive Design & Theme**: Desktop sidebar, tablet icon rail, mobile bottom navigation bar, and persistent Light/Dark mode (`[data-theme="dark"]`).

## Tech Stack

- **Backend**: Node.js, Express, `mysql2` (promise pool), `bcryptjs`, `jsonwebtoken`, `multer`, `dotenv`, `cors`
- **Database**: MySQL 8+ (`users`, `posts`, `comments`, `likes`, `followers`)
- **Frontend**: Vanilla HTML5, CSS3 (CSS custom properties), Vanilla JavaScript

## Folder Structure

```text
.
├── database/
│   ├── init.js             # Runs schema.sql and seed.sql against MySQL
│   ├── schema.sql          # Database and table definitions
│   └── seed.sql            # Sample users, posts, comments, likes, followers
├── public/
│   ├── css/
│   │   └── styles.css      # Design system, light/dark themes, responsive layout
│   ├── js/
│   │   ├── api.js          # Fetch wrapper & API client
│   │   ├── auth.js         # Token & user session helpers
│   │   ├── ui.js           # Shell nav, theme toggle, toasts, modals, notifications
│   │   ├── feed.js         # Home feed, composer, post cards, comments, edit modal
│   │   ├── login.js        # Login form validation & submission
│   │   ├── profile.js      # Profile header, 3-column grid, edit/follow/post modals
│   │   ├── register.js     # Registration form validation & submission
│   │   └── search.js       # Debounced user search & follow actions
│   ├── index.html          # Home feed page
│   ├── login.html          # Sign in page
│   ├── profile.html        # User profile page
│   ├── register.html       # Registration page
│   └── search.html         # User search page
├── src/
│   ├── config/
│   │   └── db.js           # MySQL connection pool
│   ├── middleware/
│   │   ├── auth.js         # JWT authenticate & optionalAuth middleware
│   │   ├── errorHandler.js # Centralized JSON error handler
│   │   └── upload.js       # Multer disk storage for avatars & post images
│   ├── routes/
│   │   ├── auth.js         # /api/auth/*
│   │   ├── comments.js     # /api/comments/*
│   │   ├── notifications.js# /api/notifications/*
│   │   ├── posts.js        # /api/posts/*
│   │   └── users.js        # /api/users/*
│   ├── utils/
│   │   └── validators.js   # Input & pagination validators
│   └── app.js              # Express app setup
├── uploads/
│   ├── avatars/            # Uploaded profile pictures
│   └── posts/              # Uploaded post images
├── .env.example            # Environment variable template
├── package.json
└── server.js               # Server entry point
```

## Prerequisites

- **Node.js** v18+ (recommended)
- **MySQL** 8.0+ running locally or accessible over TCP

## Installation & Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and update the values for your local MySQL instance and JWT secret:

   ```bash
   cp .env.example .env
   ```

   Example `.env`:

   ```env
   PORT=3000
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=connecthub
   JWT_SECRET=replace_with_a_strong_random_secret
   JWT_EXPIRES_IN=7d
   ```

3. **Initialize the database & seed demo data**

   Run the initialization script:

   ```bash
   npm run db:init
   ```

   *(Alternatively, execute `database/schema.sql` followed by `database/seed.sql` manually in your MySQL client.)*

4. **Start the server**

   ```bash
   npm start
   ```

   For development with auto-reload:

   ```bash
   npm run dev
   ```

5. **Open the app**

   Visit `http://localhost:3000` in your browser.

## Demo Credentials

All seeded demo accounts in `database/seed.sql` share the password **`Password123!`**:

| Full Name | Username | Email | Password |
| :--- | :--- | :--- | :--- |
| Alex Rivera | `alex_rivera` | `alex@connecthub.dev` | `Password123!` |
| Maya Lin | `maya_lin` | `maya@connecthub.dev` | `Password123!` |
| Jordan Brooks | `jordan_b` | `jordan@connecthub.dev` | `Password123!` |
| Sofia Patel | `sofia_patel` | `sofia@connecthub.dev` | `Password123!` |
| Liam Chen | `liam_chen` | `liam@connecthub.dev` | `Password123!` |

## API Endpoint Summary

### Health
- `GET /api/health` — Server health check

### Auth (`/api/auth`)
- `POST /api/auth/register` — Register a new user (`full_name`, `username`, `email`, `password`)
- `POST /api/auth/login` — Sign in with `identifier` (username or email) and `password`
- `GET /api/auth/me` — Get current authenticated user profile & counts *(auth)*

### Users (`/api/users`)
- `GET /api/users/search?q=...` — Search users by username or full name
- `GET /api/users/:username` — Get user profile and follow/post counts
- `PUT /api/users/profile` — Update `full_name`, `username`, `bio`, and optional `profile_picture` *(auth, multipart)*
- `POST /api/users/:id/follow` — Follow a user *(auth)*
- `DELETE /api/users/:id/follow` — Unfollow a user *(auth)*
- `GET /api/users/:id/followers` — List a user's followers
- `GET /api/users/:id/following` — List accounts a user is following

### Posts (`/api/posts`)
- `GET /api/posts?feed=following|explore` — Get Following or Explore feed
- `GET /api/posts/user/:userId` — Get posts by a specific user
- `GET /api/posts/:id` — Get a single post with comments
- `POST /api/posts` — Create a post (`content` + optional `image`) *(auth, multipart)*
- `PUT /api/posts/:id` — Edit own post `content` *(auth, owner)*
- `DELETE /api/posts/:id` — Delete own post *(auth, owner)*
- `POST /api/posts/:id/like` — Toggle like on a post *(auth)*

### Comments (`/api/comments`)
- `GET /api/comments/post/:postId` — List comments for a post
- `POST /api/comments/post/:postId` — Add a comment (`comment_text`) *(auth)*
- `DELETE /api/comments/:commentId` — Delete own comment *(auth, owner)*

### Notifications (`/api/notifications`)
- `GET /api/notifications` — Get recent notifications from likes, comments, and follows *(auth)*
