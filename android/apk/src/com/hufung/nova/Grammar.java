package com.hufung.nova;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pure Java, on-device grammar checker. No network, no model download. */
public final class Grammar {

    public static final class Issue {
        public final String label;
        public final String before;
        public final String after;

        Issue(String label, String before, String after) {
            this.label = label;
            this.before = before;
            this.after = after;
        }
    }

    public static final class Result {
        public final String corrected;
        public final List<Issue> issues;
        public final boolean changed;

        Result(String corrected, List<Issue> issues) {
            this.corrected = corrected;
            this.issues = issues;
            this.changed = !corrected.equals(issues.get(0).before);
        }
    }

    private static final String[][] TYPOS = {
        {"teh", "the"}, {"recieve", "receive"}, {"recieved", "received"},
        {"seperate", "separate"}, {"definately", "definitely"}, {"alot", "a lot"},
        {"thier", "their"}, {"wich", "which"}, {"adress", "address"},
        {"occured", "occurred"}, {"becuase", "because"}, {"untill", "until"},
        {"wich", "which"}, {"wierd", "weird"}, {"goverment", "government"},
        {"enviroment", "environment"}, {"acheive", "achieve"},
        {"dont", "don't"}, {"cant", "can't"}, {"wont", "won't"},
        {"isnt", "isn't"}, {"arent", "aren't"}, {"doesnt", "doesn't"},
        {"didnt", "didn't"}, {"shouldnt", "shouldn't"}, {"couldnt", "couldn't"},
        {"wouldnt", "wouldn't"}, {"havent", "haven't"}, {"hasnt", "hasn't"},
        {"it's", "it is"}, {"im", "I'm"}
    };

    private static final Pattern REPEATED = Pattern.compile("\\b(\\w+)\\s+\\1\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern SPACE_BEFORE_PUNCT = Pattern.compile("\\s+([,.;:!?])");
    private static final Pattern SPACE_AFTER_OPEN = Pattern.compile("([(\\[{])\\s+");
    private static final Pattern SPACE_BEFORE_CLOSE = Pattern.compile("\\s+([)\\]}])");
    private static final Pattern MULTI_SPACE = Pattern.compile("[^\\S\\n]{2,}");
    private static final Pattern LOOSE_I = Pattern.compile("\\bi\\b");
    private static final Pattern A_VOWEL = Pattern.compile("\\ba\\s+([aeiou]\\w*)", Pattern.CASE_INSENSITIVE);
    private static final Pattern AN_CONSONANT = Pattern.compile("\\ban\\s+([bcdfghjklmnpqrstvwxyz]\\w*)", Pattern.CASE_INSENSITIVE);
    private static final Pattern SENTENCE_START = Pattern.compile("(^|[.!?]\\s+)([a-z])");

    private static final String[][] AGREEMENT = {
        {"i is", "I am"}, {"i are", "I am"}, {"i was", "I was"},
        {"he are", "he is"}, {"she are", "she is"}, {"it are", "it is"},
        {"they is", "they are"}, {"you is", "you are"}, {"we is", "we are"},
        {"he have", "he has"}, {"she have", "she has"}, {"it have", "it has"},
        {"i has", "I have"}, {"you has", "you have"}, {"we has", "we have"},
        {"they has", "they have"}, {"more better", "better"}, {"more bigger", "bigger"}
    };

    /** Capitalise the first real word of each sentence; skip single-letter math vars. */
    private static String capitalizeSentences(String s) {
        StringBuilder out = new StringBuilder(s.length());
        boolean startOfSentence = true;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (startOfSentence && Character.isLetter(c)) {
                int end = i;
                while (end < s.length() && isWordChar(s.charAt(end))) end++;
                String word = s.substring(i, end);
                if (word.length() >= 2) {
                    out.append(Character.toUpperCase(c)).append(word.substring(1));
                } else {
                    out.append(word);
                }
                i = end - 1;
                startOfSentence = false;
            } else {
                out.append(c);
                if (c == '.' || c == '!' || c == '?') {
                    startOfSentence = true;
                } else if (!(c == ' ' || c == '\t' || c == '\n')) {
                    startOfSentence = false;
                }
            }
        }
        return out.toString();
    }

    private static boolean hasMathSyntax(String s) {
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if ("=+-*/^<>±×÷≤≥≠∞∫∑√".indexOf(c) >= 0) return true;
            if (c >= '0' && c <= '9') return true;
            if (i + 1 < s.length() && c == ' ' && (s.charAt(i + 1) >= '0' && s.charAt(i + 1) <= '9')) return true;
        }
        return false;
    }

    private static boolean ws(char c) {
        return c == ' ' || c == '\t' || c == '\n';
    }

    private static boolean isWordChar(char c) {
        return Character.isLetterOrDigit(c) || c == '_';
    }

    private static void addIssue(List<Issue> out, String label, String before, String after) {
        if (!before.equals(after)) out.add(new Issue(label, before, after));
    }

    public static Result check(String input) {
        String s = input == null ? "" : input;
        String original = s;
        List<Issue> issues = new ArrayList<Issue>();

        String prev = s;
        s = MULTI_SPACE.matcher(s).replaceAll(" ");
        addIssue(issues, "double space", prev, s);

        prev = s;
        s = LOOSE_I.matcher(s).replaceAll("I");
        addIssue(issues, "I capital", prev, s);

        prev = s;
        s = SPACE_BEFORE_PUNCT.matcher(s).replaceAll("$1");
        addIssue(issues, "space before punctuation", prev, s);

        prev = s;
        s = SPACE_AFTER_OPEN.matcher(s).replaceAll("$1");
        s = SPACE_BEFORE_CLOSE.matcher(s).replaceAll("$1");
        addIssue(issues, "bracket spacing", prev, s);

        for (String[] pair : TYPOS) {
            prev = s;
            s = replaceWord(s, pair[0], pair[1]);
            addIssue(issues, pair[0] + " → " + pair[1], prev, s);
        }

        for (String[] pair : AGREEMENT) {
            prev = s;
            s = replacePhrase(s, pair[0], pair[1]);
            addIssue(issues, pair[0] + " → " + pair[1], prev, s);
        }

        prev = s;
        Matcher m = A_VOWEL.matcher(s);
        StringBuffer sb = new StringBuffer();
        while (m.find()) m.appendReplacement(sb, Matcher.quoteReplacement("an " + m.group(1)));
        m.appendTail(sb);
        s = sb.toString();
        addIssue(issues, "a → an before vowel", prev, s);

        prev = s;
        Matcher m2 = AN_CONSONANT.matcher(s);
        StringBuffer sb2 = new StringBuffer();
        while (m2.find()) {
            String g = m2.group(1).toLowerCase();
            if (g.startsWith("hour") || g.startsWith("honest") || g.startsWith("hon")) continue;
            m2.appendReplacement(sb2, Matcher.quoteReplacement("a " + m2.group(1)));
        }
        m2.appendTail(sb2);
        s = sb2.toString();
        addIssue(issues, "an → a before consonant", prev, s);

        prev = s;
        Matcher rep = REPEATED.matcher(s);
        StringBuffer sb3 = new StringBuffer();
        while (rep.find()) {
            String word = rep.group(1);
            if (word.equalsIgnoreCase("that") || word.equalsIgnoreCase("had")) {
                rep.appendReplacement(sb3, Matcher.quoteReplacement(word + " " + word));
            } else {
                rep.appendReplacement(sb3, Matcher.quoteReplacement(word));
            }
        }
        rep.appendTail(sb3);
        s = sb3.toString();
        addIssue(issues, "repeated word", prev, s);

        prev = s;
        if (!hasMathSyntax(s)) {
            s = capitalizeSentences(s);
        }
        addIssue(issues, "sentence capital", prev, s);

        prev = s;
        s = s.replaceAll("[ \\t]+$", "");
        addIssue(issues, "trailing space", prev, s);

        prev = s;
        // Ensure a space AFTER , ; : ! ? when followed immediately by a letter.
        // Must run LAST: phrase rules can otherwise join a word to the punctuation.
        s = s.replaceAll("([,;:!?])(?=[A-Za-z])", "$1 ");
        addIssue(issues, "space after punctuation", prev, s);

        // The first issue stores the original text so callers can show "before".
        if (issues.isEmpty()) return new Result(original, new ArrayList<Issue>());
        Issue first = issues.get(0);
        issues.set(0, new Issue(first.label, original, first.after));
        return new Result(s, issues);
    }

    private static String replaceWord(String text, String from, String to) {
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < text.length()) {
            int j = i;
            while (j < text.length() && isWordChar(text.charAt(j))) j++;
            String word = text.substring(i, j);
            if (word.equalsIgnoreCase(from)) {
                out.append(to);
            } else {
                out.append(word);
            }
            i = j;
            if (i < text.length() && !isWordChar(text.charAt(i))) {
                out.append(text.charAt(i));
                i++;
            }
        }
        return out.toString();
    }

    private static String replacePhrase(String text, String from, String to) {
        StringBuilder out = new StringBuilder();
        String[] words = from.split(" ");
        int i = 0;
        while (i < text.length()) {
            boolean matched = false;
            int end = i;
            int w = 0;
            int p = i;
            while (w < words.length) {
                while (p < text.length() && ws(text.charAt(p))) p++;
                int start = p;
                while (p < text.length() && isWordChar(text.charAt(p))) p++;
                if (start == p || !text.substring(start, p).equalsIgnoreCase(words[w])) break;
                end = p;
                w++;
            }
            if (w == words.length) {
                out.append(to);
                i = end;
                matched = true;
            }
            if (!matched) {
                out.append(text.charAt(i));
                i++;
            }
        }
        return out.toString();
    }
}
