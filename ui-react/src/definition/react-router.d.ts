import 'react-router';

// https://reactrouter.com/7.18.0/api/hooks/useNavigate#return-type-augmentation
declare module "react-router" {
  interface NavigateFunction {
    (to: To, options?: NavigateOptions): void;
    (delta: number): void;
  }
}