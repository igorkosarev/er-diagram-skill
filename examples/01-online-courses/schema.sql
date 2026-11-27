-- Online course platform (PostgreSQL)
CREATE TABLE users (
  id          uuid PRIMARY KEY,
  email       text NOT NULL UNIQUE,
  full_name   text NOT NULL,
  role        text NOT NULL CHECK (role IN ('student','instructor','admin'))
);

CREATE TABLE categories (
  id         serial PRIMARY KEY,
  name       text NOT NULL UNIQUE,
  parent_id  int REFERENCES categories(id)
);

CREATE TABLE courses (
  id             uuid PRIMARY KEY,
  title          text NOT NULL,
  category_id    int  NOT NULL REFERENCES categories(id),
  instructor_id  uuid NOT NULL REFERENCES users(id),
  price          numeric(10,2) NOT NULL,
  published_at   timestamptz
);

CREATE TABLE modules (
  id         uuid PRIMARY KEY,
  course_id  uuid NOT NULL REFERENCES courses(id),
  title      text NOT NULL,
  position   int  NOT NULL
);

CREATE TABLE lessons (
  id          uuid PRIMARY KEY,
  module_id   uuid NOT NULL REFERENCES modules(id),
  title       text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('video','article','quiz')),
  duration_s  int
);

CREATE TABLE enrollments (
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id),
  course_id    uuid NOT NULL REFERENCES courses(id),
  enrolled_at  timestamptz NOT NULL,
  UNIQUE (user_id, course_id)
);

CREATE TABLE lesson_progress (
  enrollment_id  uuid REFERENCES enrollments(id),
  lesson_id      uuid REFERENCES lessons(id),
  completed_at   timestamptz,
  PRIMARY KEY (enrollment_id, lesson_id)
);

CREATE TABLE orders (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id),
  total       numeric(10,2) NOT NULL,
  status      text NOT NULL CHECK (status IN ('pending','paid','refunded')),
  created_at  timestamptz NOT NULL
);

CREATE TABLE order_items (
  order_id   uuid REFERENCES orders(id),
  course_id  uuid REFERENCES courses(id),
  price      numeric(10,2) NOT NULL,
  PRIMARY KEY (order_id, course_id)
);

CREATE TABLE certificates (
  id             uuid PRIMARY KEY,
  enrollment_id  uuid NOT NULL UNIQUE REFERENCES enrollments(id),
  issued_at      timestamptz NOT NULL,
  code           text NOT NULL UNIQUE
);

CREATE TABLE reviews (
  id         uuid PRIMARY KEY,
  course_id  uuid NOT NULL REFERENCES courses(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body       text
);
