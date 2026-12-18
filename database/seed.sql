USE circlenet;

-- All demo users share the password: Password123!
INSERT INTO users (user_id, full_name, username, email, password, profile_picture, bio) VALUES
  (1, 'Alex Rivera', 'alex_rivera', 'alex@circlenet.dev', '$2a$10$tgmomawNXf9hhoQSWizqcOx1xp5rKkTkNmmXi3ywZ423WnxMVssP6', NULL, 'Product designer & weekend photographer. Exploring minimal interfaces and coffee shops.'),
  (2, 'Maya Lin', 'maya_lin', 'maya@circlenet.dev', '$2a$10$tgmomawNXf9hhoQSWizqcOx1xp5rKkTkNmmXi3ywZ423WnxMVssP6', NULL, 'Full-stack developer building open-source tools. Runner & plant parent.'),
  (3, 'Jordan Brooks', 'jordan_b', 'jordan@circlenet.dev', '$2a$10$tgmomawNXf9hhoQSWizqcOx1xp5rKkTkNmmXi3ywZ423WnxMVssP6', NULL, 'Traveler, foodie, and amateur chef. Sharing everyday moments.'),
  (4, 'Sofia Patel', 'sofia_patel', 'sofia@circlenet.dev', '$2a$10$tgmomawNXf9hhoQSWizqcOx1xp5rKkTkNmmXi3ywZ423WnxMVssP6', NULL, 'Digital illustrator & motion enthusiast. Always sketching something new.'),
  (5, 'Liam Chen', 'liam_chen', 'liam@circlenet.dev', '$2a$10$tgmomawNXf9hhoQSWizqcOx1xp5rKkTkNmmXi3ywZ423WnxMVssP6', NULL, 'Music producer and synth nerd. Late-night studio sessions.');

INSERT INTO posts (post_id, user_id, content, image) VALUES
  (1, 1, 'Morning light hitting the studio desk just right. Starting the week with a fresh UI sprint!', NULL),
  (2, 2, 'Just shipped a dark mode toggle that respects system preferences and saves cleanly to localStorage. Small details matter.', NULL),
  (3, 3, 'Homemade sourdough finally came out with the crust I have been chasing for months. Worth every failed loaf!', NULL),
  (4, 4, 'Testing out a new pastel color palette for an upcoming illustration series. Which vibe do you prefer—warm terracotta or cool slate?', NULL),
  (5, 5, 'Late night synth jam—layering analog pads with a crisp lo-fi drum loop.', NULL),
  (6, 1, 'Weekend hike up to the ridge. Nothing beats stepping away from screens for a few hours.', NULL);

INSERT INTO comments (comment_id, post_id, user_id, comment_text) VALUES
  (1, 1, 2, 'Clean setup! Good luck with the sprint.'),
  (2, 1, 4, 'Love the morning lighting here.'),
  (3, 2, 1, 'Dark mode is essential. Nice work!'),
  (4, 3, 2, 'Save me a slice next time!'),
  (5, 4, 3, 'Warm terracotta all the way!'),
  (6, 5, 1, 'Drop a snippet when it is ready!');

INSERT INTO likes (post_id, user_id) VALUES
  (1, 2),
  (1, 3),
  (1, 4),
  (2, 1),
  (2, 4),
  (3, 1),
  (3, 2),
  (3, 5),
  (4, 1),
  (4, 3),
  (5, 2),
  (6, 2),
  (6, 3);

INSERT INTO followers (follower_id, following_id) VALUES
  (1, 2),
  (1, 3),
  (1, 4),
  (2, 1),
  (2, 4),
  (2, 5),
  (3, 1),
  (3, 2),
  (4, 1),
  (4, 2),
  (5, 2),
  (5, 3);
