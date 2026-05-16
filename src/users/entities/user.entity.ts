export interface User {
  userId: string;
  name: string;
  role: 'staff' | 'admin';
  createdAt: string;
}
