
        import { Counter } from "./Counter";
        let requests = 0;
        export default function Provider() { return <Counter request={++requests} />; }