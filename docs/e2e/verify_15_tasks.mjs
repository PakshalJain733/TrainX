import { chromium } from '../../Frontend/node_modules/playwright/index.mjs';
import { query } from '../../Backend/src/config/db.js';
import { generateToken } from '../../Backend/src/utils/generateToken.js';
import { runCodeInSandbox } from '../../Backend/src/services/code.executor.service.js';
import { spawnSync } from 'child_process';

const FRONTEND_URL = 'http://localhost:5173';
const API_URL = 'http://localhost:5000/api/v1';

async function getUserAndToken(email) {
  const rows = await query('SELECT id, name, email, role, college_id FROM users WHERE email = ? LIMIT 1', [email]);
  const u = { ...rows[0], must_change_password: false, is_first_login: false };
  const token = generateToken({ userId: u.id, id: u.id, role: u.role, college_id: u.college_id, email: u.email });
  return { user: u, token };
}

const TASKS = [
  // D1
  {
    key: 'D1.1', title: 'Student Details', hasInput: false,
    desc: 'Store name="Rahul", age=20, marks=85.5, grade=\'A\' in variables and print each on a new line with labels.',
    ref: `public class Main {\n  public static void main(String[] args) {\n    String name = "Rahul";\n    int age = 20;\n    double marks = 85.5;\n    char grade = 'A';\n    System.out.println("Name: " + name);\n    System.out.println("Age: " + age);\n    System.out.println("Marks: " + marks);\n    System.out.println("Grade: " + grade);\n  }\n}`,
    altPrintf: `public class Main {\n  public static void main(String[] args) {\n    System.out.printf("Name: %s\\nAge: %d\\nMarks: %.1f\\nGrade: %c\\n", "Rahul", 20, 85.5, 'A');\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Name: Wrong"); } }`,
    ce: `public class Main {\n  public static void main(String[] a) {\n    int x = 1\n  }\n}`,
    cases: [{ input: '', expected: 'Name: Rahul\nAge: 20\nMarks: 85.5\nGrade: A', hidden: false }],
  },
  {
    key: 'D1.2', title: 'Simple Calculator', hasInput: false,
    desc: 'Declare a=20, b=5 and print Sum, Difference, Product, Quotient on separate lines.',
    ref: `public class Main {\n  public static void main(String[] args) {\n    int a = 20, b = 5;\n    System.out.println("Sum: " + (a + b));\n    System.out.println("Difference: " + (a - b));\n    System.out.println("Product: " + (a * b));\n    System.out.println("Quotient: " + (a / b));\n  }\n}`,
    altPrintf: `public class Main {\n  public static void main(String[] args) {\n    System.out.printf("Sum: %d Difference: %d Product: %d Quotient: %d", 25, 15, 100, 4);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Sum: 0"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [{ input: '', expected: 'Sum: 25\nDifference: 15\nProduct: 100\nQuotient: 4', hidden: false }],
  },
  {
    key: 'D1.3', title: 'Area & Perimeter of Rectangle', hasInput: false,
    desc: 'Declare length=12, breadth=5 and print Area and Perimeter.',
    ref: `public class Main {\n  public static void main(String[] args) {\n    int l = 12, b = 5;\n    System.out.println("Area: " + (l * b));\n    System.out.println("Perimeter: " + (2 * (l + b)));\n  }\n}`,
    altPrintf: `public class Main {\n  public static void main(String[] args) {\n    System.out.print("Area: 60\\nPerimeter: 34\\n");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Area: 10"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [{ input: '', expected: 'Area: 60\nPerimeter: 34', hidden: false }],
  },
  // D2
  {
    key: 'D2.1', title: 'Integer to Double', hasInput: true,
    desc: 'Read an integer, convert to double, and print "Double: <val>".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter integer: ");\n    double d = sc.nextInt();\n    System.out.println("Double: " + d);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter integer:");\n    double d = sc.nextInt();\n    System.out.println("Double: " + d);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Double: 0.0"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '10\n', expected: 'Enter integer: Double: 10.0', hidden: false },
      { input: '0\n', expected: 'Enter integer: Double: 0.0', hidden: false },
      { input: '-7\n', expected: 'Enter integer: Double: -7.0', hidden: true },
      { input: '999\n', expected: 'Enter integer: Double: 999.0', hidden: true },
      { input: '42\n', expected: 'Enter integer: Double: 42.0', hidden: true },
    ],
  },
  {
    key: 'D2.2', title: 'Double to Integer', hasInput: true,
    desc: 'Read a double (e.g. 45.78), cast to int (45), print "Integer: <val>".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter double: ");\n    int n = (int) sc.nextDouble();\n    System.out.println("Integer: " + n);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter double:");\n    int n = (int) sc.nextDouble();\n    System.out.println("Integer: " + n);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Integer: -1"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '45.78\n', expected: 'Enter double: Integer: 45', hidden: false },
      { input: '9.99\n', expected: 'Enter double: Integer: 9', hidden: false },
      { input: '0.5\n', expected: 'Enter double: Integer: 0', hidden: true },
      { input: '-3.7\n', expected: 'Enter double: Integer: -3', hidden: true },
      { input: '100.0\n', expected: 'Enter double: Integer: 100', hidden: true },
    ],
  },
  {
    key: 'D2.3', title: 'Average Marks of 3 Ints', hasInput: true,
    desc: 'Read 3 integers and print average formatted to 2 decimal places.',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter 3 marks: ");\n    int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n    System.out.printf("Average: %.2f\\n", (a + b + c) / 3.0);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter 3 marks:");\n    int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n    System.out.printf("Average: %.2f\\n", (a + b + c) / 3.0);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Average: 0.00"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '80 90 85\n', expected: 'Enter 3 marks: Average: 85.00', hidden: false },
      { input: '10\n20\n31\n', expected: 'Enter 3 marks: Average: 20.33', hidden: false },
      { input: '0 0 0\n', expected: 'Enter 3 marks: Average: 0.00', hidden: true },
      { input: '100 100 100\n', expected: 'Enter 3 marks: Average: 100.00', hidden: true },
      { input: '70 71 71\n', expected: 'Enter 3 marks: Average: 70.67', hidden: true },
    ],
  },
  // D3
  {
    key: 'D3.1', title: 'Even or Odd', hasInput: true,
    desc: 'Read an integer and print "Even" or "Odd".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number: ");\n    int n = sc.nextInt();\n    System.out.println(n % 2 == 0 ? "Even" : "Odd");\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number:");\n    int n = sc.nextInt();\n    System.out.println(n % 2 == 0 ? "Even" : "Odd");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Neither"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '4\n', expected: 'Enter number: Even', hidden: false },
      { input: '7\n', expected: 'Enter number: Odd', hidden: false },
      { input: '0\n', expected: 'Enter number: Even', hidden: true },
      { input: '-3\n', expected: 'Enter number: Odd', hidden: true },
      { input: '-8\n', expected: 'Enter number: Even', hidden: true },
    ],
  },
  {
    key: 'D3.2', title: 'Largest of Three', hasInput: true,
    desc: 'Read 3 integers and print the largest using if-else.',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter 3 numbers: ");\n    int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n    int m = a;\n    if (b >= m && b >= c) m = b;\n    else if (c >= m) m = c;\n    System.out.println("Largest: " + m);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter 3 numbers:");\n    int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n    System.out.println("Largest: " + Math.max(a, Math.max(b, c)));\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Largest: -999"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '3 9 5\n', expected: 'Enter 3 numbers: Largest: 9', hidden: false },
      { input: '10\n2\n7\n', expected: 'Enter 3 numbers: Largest: 10', hidden: false },
      { input: '5 5 5\n', expected: 'Enter 3 numbers: Largest: 5', hidden: true },
      { input: '-10 -3 -20\n', expected: 'Enter 3 numbers: Largest: -3', hidden: true },
      { input: '1 2 100\n', expected: 'Enter 3 numbers: Largest: 100', hidden: true },
    ],
  },
  {
    key: 'D3.3', title: 'Grade Calculator', hasInput: true,
    desc: 'Read marks (0-100) and print Grade: A (90-100), B (75-89), C (60-74), D (40-59), Fail (<40).',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter marks: ");\n    int m = sc.nextInt();\n    if (m >= 90) System.out.println("A");\n    else if (m >= 75) System.out.println("B");\n    else if (m >= 60) System.out.println("C");\n    else if (m >= 40) System.out.println("D");\n    else System.out.println("Fail");\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter marks:");\n    int m = sc.nextInt();\n    System.out.println(m>=90?"A":m>=75?"B":m>=60?"C":m>=40?"D":"Fail");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Z"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '100\n', expected: 'Enter marks: A', hidden: false },
      { input: '75\n', expected: 'Enter marks: B', hidden: false },
      { input: '90\n', expected: 'Enter marks: A', hidden: true },
      { input: '89\n', expected: 'Enter marks: B', hidden: true },
      { input: '74\n', expected: 'Enter marks: C', hidden: true },
      { input: '60\n', expected: 'Enter marks: C', hidden: true },
      { input: '59\n', expected: 'Enter marks: D', hidden: true },
      { input: '40\n', expected: 'Enter marks: D', hidden: true },
      { input: '39\n', expected: 'Enter marks: Fail', hidden: true },
      { input: '0\n', expected: 'Enter marks: Fail', hidden: true },
    ],
  },
  // D4
  {
    key: 'D4.1', title: 'Day Calculator', hasInput: true,
    desc: 'Read 1-7 and print Monday..Sunday using switch, or "Invalid".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter day: ");\n    int d = sc.nextInt();\n    switch (d) {\n      case 1: System.out.println("Monday"); break;\n      case 2: System.out.println("Tuesday"); break;\n      case 3: System.out.println("Wednesday"); break;\n      case 4: System.out.println("Thursday"); break;\n      case 5: System.out.println("Friday"); break;\n      case 6: System.out.println("Saturday"); break;\n      case 7: System.out.println("Sunday"); break;\n      default: System.out.println("Invalid");\n    }\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter day:");\n    int d = sc.nextInt();\n    String[] days = {"","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"};\n    System.out.println(d>=1&&d<=7?days[d]:"Invalid");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Unknown"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '1\n', expected: 'Enter day: Monday', hidden: false },
      { input: '7\n', expected: 'Enter day: Sunday', hidden: false },
      { input: '0\n', expected: 'Enter day: Invalid', hidden: true },
      { input: '8\n', expected: 'Enter day: Invalid', hidden: true },
      { input: '4\n', expected: 'Enter day: Thursday', hidden: true },
    ],
  },
  {
    key: 'D4.2', title: 'Multiplication Table 1-10', hasInput: true,
    desc: 'Read n and print n x 1 = n through n x 10 = 10n.',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number: ");\n    int n = sc.nextInt();\n    for (int i = 1; i <= 10; i++) System.out.println(n + " x " + i + " = " + (n * i));\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number:");\n    int n = sc.nextInt();\n    for (int i = 1; i <= 10; i++) System.out.printf("%d x %d = %d\\n", n, i, n * i);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("0"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '5\n', expected: 'Enter number: 5 x 1 = 5\n5 x 2 = 10\n5 x 3 = 15\n5 x 4 = 20\n5 x 5 = 25\n5 x 6 = 30\n5 x 7 = 35\n5 x 8 = 40\n5 x 9 = 45\n5 x 10 = 50', hidden: false },
      { input: '1\n', expected: 'Enter number: 1 x 1 = 1\n1 x 2 = 2\n1 x 3 = 3\n1 x 4 = 4\n1 x 5 = 5\n1 x 6 = 6\n1 x 7 = 7\n1 x 8 = 8\n1 x 9 = 9\n1 x 10 = 10', hidden: false },
      { input: '0\n', expected: 'Enter number: 0 x 1 = 0\n0 x 2 = 0\n0 x 3 = 0\n0 x 4 = 0\n0 x 5 = 0\n0 x 6 = 0\n0 x 7 = 0\n0 x 8 = 0\n0 x 9 = 0\n0 x 10 = 0', hidden: true },
      { input: '12\n', expected: 'Enter number: 12 x 1 = 12\n12 x 2 = 24\n12 x 3 = 36\n12 x 4 = 48\n12 x 5 = 60\n12 x 6 = 72\n12 x 7 = 84\n12 x 8 = 96\n12 x 9 = 108\n12 x 10 = 120', hidden: true },
      { input: '9\n', expected: 'Enter number: 9 x 1 = 9\n9 x 2 = 18\n9 x 3 = 27\n9 x 4 = 36\n9 x 5 = 45\n9 x 6 = 54\n9 x 7 = 63\n9 x 8 = 72\n9 x 9 = 81\n9 x 10 = 90', hidden: true },
    ],
  },
  {
    key: 'D4.3', title: 'Sum of Natural Numbers', hasInput: true,
    desc: 'Read n (1..1000) and print "Sum: <sum>".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter n: ");\n    int n = sc.nextInt(), s = 0;\n    for (int i = 1; i <= n; i++) s += i;\n    System.out.println("Sum: " + s);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter n:");\n    int n = sc.nextInt();\n    System.out.println("Sum: " + (n * (n + 1) / 2));\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Sum: -1"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '5\n', expected: 'Enter n: Sum: 15', hidden: false },
      { input: '1\n', expected: 'Enter n: Sum: 1', hidden: false },
      { input: '1000\n', expected: 'Enter n: Sum: 500500', hidden: true },
      { input: '10\n', expected: 'Enter n: Sum: 55', hidden: true },
      { input: '0\n', expected: 'Enter n: Sum: 0', hidden: true },
    ],
  },
  // D5
  {
    key: 'D5.1', title: 'Electricity Bill', hasInput: true,
    desc: '0-100 units @ Rs.2, 101-200 @ Rs.3, >200 @ Rs.5. Print "Bill: Rs. <amt>".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter units: ");\n    int u = sc.nextInt(), bill = 0;\n    if (u <= 100) bill = u * 2;\n    else if (u <= 200) bill = 100 * 2 + (u - 100) * 3;\n    else bill = 100 * 2 + 100 * 3 + (u - 200) * 5;\n    System.out.println("Bill: Rs. " + bill);\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter units:");\n    int u = sc.nextInt();\n    int bill = u<=100 ? u*2 : u<=200 ? 200+(u-100)*3 : 500+(u-200)*5;\n    System.out.println("Bill: Rs. " + bill);\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Bill: Rs. 9999"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '100\n', expected: 'Enter units: Bill: Rs. 200', hidden: false },
      { input: '150\n', expected: 'Enter units: Bill: Rs. 350', hidden: false },
      { input: '250\n', expected: 'Enter units: Bill: Rs. 750', hidden: true },
      { input: '0\n', expected: 'Enter units: Bill: Rs. 0', hidden: true },
      { input: '200\n', expected: 'Enter units: Bill: Rs. 500', hidden: true },
    ],
  },
  {
    key: 'D5.2', title: 'Palindrome Number', hasInput: true,
    desc: 'Read an integer and print "Palindrome" or "Not Palindrome".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number: ");\n    int n = sc.nextInt(), orig = n, rev = 0;\n    while (n > 0) { rev = rev * 10 + n % 10; n /= 10; }\n    System.out.println(orig == rev ? "Palindrome" : "Not Palindrome");\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter number:");\n    int n = sc.nextInt(), orig = n, rev = 0;\n    while (n > 0) { rev = rev * 10 + n % 10; n /= 10; }\n    System.out.println(orig == rev ? "Palindrome" : "Not Palindrome");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Invalid"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '121\n', expected: 'Enter number: Palindrome', hidden: false },
      { input: '123\n', expected: 'Enter number: Not Palindrome', hidden: false },
      { input: '7\n', expected: 'Enter number: Palindrome', hidden: true },
      { input: '1221\n', expected: 'Enter number: Palindrome', hidden: true },
      { input: '10\n', expected: 'Enter number: Not Palindrome', hidden: true },
    ],
  },
  {
    key: 'D5.3', title: 'Number Guessing', hasInput: true,
    desc: 'Secret is 42. Read guess and print "Too High", "Too Low", or "Correct Guess".',
    ref: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter guess: ");\n    int g = sc.nextInt();\n    if (g > 42) System.out.println("Too High");\n    else if (g < 42) System.out.println("Too Low");\n    else System.out.println("Correct Guess");\n  }\n}`,
    noSpacePrompt: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    System.out.print("Enter guess:");\n    int g = sc.nextInt();\n    System.out.println(g>42?"Too High":g<42?"Too Low":"Correct Guess");\n  }\n}`,
    wrong: `public class Main { public static void main(String[] a) { System.out.println("Wrong"); } }`,
    ce: `public class Main { public static void main(String[] a) { int x = 1 } }`,
    cases: [
      { input: '50\n', expected: 'Enter guess: Too High', hidden: false },
      { input: '42\n', expected: 'Enter guess: Correct Guess', hidden: false },
      { input: '10\n', expected: 'Enter guess: Too Low', hidden: true },
      { input: '41\n', expected: 'Enter guess: Too Low', hidden: true },
      { input: '43\n', expected: 'Enter guess: Too High', hidden: true },
    ],
  },
];

async function apiPost(url, token, body) {
  const r = await fetch(`${API_URL}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}

async function main() {
  const admin = await getUserAndToken('rahul12@kjs12.ac.in');
  const student = await getUserAndToken('dummystudent@kjs12.ac.in');
  const createdIds = [];
  const taskReport = [];

  try {
    // ── 15 Tasks Matrix ──
    for (const t of TASKS) {
      const createRes = await apiPost('/admin/practice-problems', admin.token, {
        title: `[V15] ${t.key} ${t.title}`,
        topic: 'Verification',
        difficulty: 'Easy',
        language: 'Java',
        xp: 100,
        description: t.desc,
        execution_mode: 'interactive',
        output_matching: 'flexible',
        reference_language: 'Java',
        reference_solution: t.ref,
        testCases: t.cases.map((c) => ({ input: c.input, expected_output: c.expected, expectedOutput: c.expected, is_hidden: c.hidden, isHidden: c.hidden })),
      });
      const probId = createRes.json?.data?.id;
      if (probId) createdIds.push(probId);

      // 1. Validate
      const valRes = await apiPost('/code/validate', admin.token, {
        execution_mode: 'interactive',
        output_matching: 'flexible',
        language: 'java',
        code: t.ref,
        testCases: t.cases.map((c) => ({ input: c.input, expectedOutput: c.expected })),
      });
      const valPass = Boolean(valRes.json?.data?.allPassed);

      // 2. Submit Ref (Accepted)
      await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, probId]);
      const accRes = await apiPost('/code/submit', student.token, { language: 'java', code: t.ref, problem_id: probId, source: 'practice_problem' });

      // 3. Variant (noSpacePrompt or altPrintf)
      const altCode = t.noSpacePrompt || t.altPrintf;
      await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, probId]);
      const altRes = await apiPost('/code/submit', student.token, { language: 'java', code: altCode, problem_id: probId, source: 'practice_problem' });

      // 4. Wrong Answer
      await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, probId]);
      const waRes = await apiPost('/code/submit', student.token, { language: 'java', code: t.wrong, problem_id: probId, source: 'practice_problem' });

      // 5. Compile Error
      await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, probId]);
      const ceRes = await apiPost('/code/submit', student.token, { language: 'java', code: t.ce, problem_id: probId, source: 'practice_problem' });

      // 6. TLE (on D1.1, D3.1, D5.3 to keep total time reasonable, or all? Let's run on D1.1, D3.1, D5.3)
      let tleStatus = 'skipped';
      if (['D1.1', 'D3.1', 'D5.3'].includes(t.key)) {
        await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, probId]);
        const tleRes = await apiPost('/code/submit', student.token, {
          language: 'java',
          code: 'public class Main { public static void main(String[] a) { while(true){} } }',
          problem_id: probId,
          source: 'practice_problem',
        });
        tleStatus = tleRes.json?.data?.status;
      }

      // 7. Student API Security Check
      const stuGet = await fetch(`${API_URL}/student/practice-problems/${probId}`, {
        headers: { Authorization: `Bearer ${student.token}` },
      });
      const stuJson = await stuGet.json();
      const stuTxt = JSON.stringify(stuJson);
      const secOk = !stuTxt.includes('reference_solution') && !(stuJson.data?.testCases || []).some((x) => x.is_hidden);

      const row = {
        key: t.key,
        validate: valPass ? 'PASS' : 'FAIL',
        refSubmit: accRes.json?.data?.status === 'accepted' ? 'PASS' : `FAIL(${accRes.json?.data?.status})`,
        variant: altRes.json?.data?.status === 'accepted' ? 'PASS' : `FAIL(${altRes.json?.data?.status})`,
        wrong: ['wrong_answer', 'partial'].includes(waRes.json?.data?.status) ? 'PASS' : `FAIL(${waRes.json?.data?.status})`,
        compileErr: ceRes.json?.data?.status === 'compilation_error' ? 'PASS' : `FAIL(${ceRes.json?.data?.status})`,
        tle: tleStatus === 'skipped' ? '—' : (tleStatus === 'time_limit_exceeded' ? 'PASS' : `FAIL(${tleStatus})`),
        sec: secOk ? 'PASS' : 'FAIL',
      };
      taskReport.push(row);
      console.log(t.key, JSON.stringify(row));
    }

    // ── UI Interactive Run check via Playwright (No-input D1.1 & Input D3.1) ──
    const browser = await chromium.launch({ headless: true });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(FRONTEND_URL, { waitUntil: 'domcontentloaded' });
      await page.evaluate(({ u, t }) => {
        localStorage.setItem('token', t); localStorage.setItem('user', JSON.stringify(u));
        sessionStorage.setItem('token', t); sessionStorage.setItem('user', JSON.stringify(u));
      }, { u: student.user, t: student.token });

      // D1.1 (no-input) interactive Run
      await page.goto(`${FRONTEND_URL}/student/coding-platform/practice-${createdIds[0]}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      await page.evaluate((c) => { const m = window.monaco?.editor?.getModels?.(); if (m?.[0]) m[0].setValue(c); }, TASKS[0].ref);
      await page.locator('button:has-text("Run")').first().click();
      await page.waitForTimeout(4500);
      const d1RunTxt = await page.locator('.cp-console-output').innerText();
      console.log('UI RUN D1.1 (no-input):', JSON.stringify(d1RunTxt));

      // D3.1 (input) interactive Run
      await page.goto(`${FRONTEND_URL}/student/coding-platform/practice-${createdIds[6]}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      await page.evaluate((c) => { const m = window.monaco?.editor?.getModels?.(); if (m?.[0]) m[0].setValue(c); }, TASKS[6].ref);
      await page.locator('button:has-text("Run")').first().click();
      const termIn = page.locator('input[aria-label="Interactive terminal input"]');
      await termIn.waitFor({ timeout: 20000 });
      await termIn.fill('4');
      await termIn.press('Enter');
      await page.waitForTimeout(4000);
      const d3RunTxt = await page.locator('.cp-console-output').innerText();
      console.log('UI RUN D3.1 (input=4):', JSON.stringify(d3RunTxt));
    } finally {
      await browser.close();
    }

    // ── Cross-Cutting Checks A-F ──
    console.log('\n=== CROSS-CUTTING CHECKS ===');
    // A. Rupee symbol in Docker + Windows host
    const rupeeCode = `public class Main { public static void main(String[] a) { System.out.println("Rs. 200 \\u20B9200"); } }`;
    const rupeeLiteral = `public class Main { public static void main(String[] a) { System.out.println("Rs. 200 ₹200"); } }`;
    const rDockerLit = await runCodeInSandbox({ language: 'java', code: rupeeLiteral, stdin: '' });
    console.log('A1 Docker literal ₹:', { compErr: rDockerLit.compilationError, exit: rDockerLit.exitCode, stdout: rDockerLit.stdout.trim(), stderr: rDockerLit.stderr.trim() });
    const locRes = spawnSync('docker', ['run', '--rm', 'trainx-code-runner', 'sh', '-c', 'locale; echo LANG=$LANG'], { encoding: 'utf8' });
    console.log('B1 Container locale:', locRes.stdout.trim());

    // B. printf("%.2f", 85.5) and Scanner.nextDouble() 75.5
    const locCode = `import java.util.*; public class Main { public static void main(String[] a) { Scanner s=new Scanner(System.in); double d=s.nextDouble(); System.out.printf("%.2f %.2f\\n", 85.5, d); } }`;
    const rLoc = await runCodeInSandbox({ language: 'java', code: locCode, stdin: '75.5\n' });
    console.log('B2 Locale printf/Scanner:', { exit: rLoc.exitCode, stdout: rLoc.stdout.trim(), stderr: rLoc.stderr.trim() });

    // C. Scanner edge cases: nextInt + nextLine, trailing spaces, no final newline
    const scNextLine = `import java.util.*; public class Main { public static void main(String[] a) { Scanner s=new Scanner(System.in); int n=s.nextInt(); String line=s.nextLine(); System.out.println(n + ":" + line); } }`;
    const rC1 = await runCodeInSandbox({ language: 'java', code: scNextLine, stdin: '5\nhello\n' });
    const scNoNl = `import java.util.*; public class Main { public static void main(String[] a) { Scanner s=new Scanner(System.in); System.out.println(s.nextInt()+s.nextInt()); } }`;
    const rC2 = await runCodeInSandbox({ language: 'java', code: scNoNl, stdin: '3   4' });
    console.log('C1 nextInt+nextLine:', JSON.stringify(rC1.stdout.trim()), '| C2 trailing spaces + no final newline:', JSON.stringify(rC2.stdout.trim()));

    // D. Class names: public class Main, public class Solution, non-public class Helper
    const rD1 = await runCodeInSandbox({ language: 'java', code: 'public class Main { public static void main(String[] a){ System.out.println("ok-main"); } }', stdin: '' });
    const rD2 = await runCodeInSandbox({ language: 'java', code: 'public class Solution { public static void main(String[] a){ System.out.println("ok-sol"); } }', stdin: '' });
    const rD3 = await runCodeInSandbox({ language: 'java', code: 'class Helper { public static void main(String[] a){ System.out.println("ok-helper"); } }', stdin: '' });
    console.log('D1 Main:', rD1.exitCode, rD1.stdout.trim(), '| D2 Solution:', rD2.exitCode, rD2.stdout.trim(), '| D3 non-public Helper:', rD3.exitCode, rD3.stdout.trim(), rD3.stderr.trim());

    // F. Missing program output (no println at all) -> Wrong Answer, not crash
    await query('DELETE FROM coding_submissions WHERE student_id = ? AND problem_id = ?', [student.user.id, createdIds[0]]);
    const fRes = await apiPost('/code/submit', student.token, {
      language: 'java',
      code: 'public class Main { public static void main(String[] a) {} }',
      problem_id: createdIds[0],
      source: 'practice_problem',
    });
    console.log('F Missing output:', { http: fRes.status, status: fRes.json?.data?.status });

    console.log('\n=== 15 TASKS TABLE ===');
    console.table(taskReport);
  } finally {
    if (createdIds.length > 0) {
      const ph = createdIds.map(() => '?').join(',');
      await query(`DELETE FROM coding_submissions WHERE problem_id IN (${ph})`, createdIds);
      await query(`DELETE FROM coding_test_cases WHERE problem_id IN (${ph})`, createdIds);
      await query(`DELETE FROM coding_problems WHERE id IN (${ph})`, createdIds);
      await query(`DELETE FROM practice_problems WHERE id IN (${ph})`, createdIds);
      console.log(`Cleaned up ${createdIds.length} throwaway tasks.`);
    }
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
