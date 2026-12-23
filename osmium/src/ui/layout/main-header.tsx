import { For, Show, createSignal, onSettled } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { clientOnly } from "@solidjs/web";

import { ProjectLogo, GitHubIcon, DiscordIcon } from "../logo";
import { ThemeSelector } from "./theme-selector";
import { MobileNavigation } from "./mobile-navigation";
import { LanguageSelector } from "./language-selector";

import { useProject, useRouteConfig } from "../../utils";
import { useOsmiumThemeState } from "../../context";

// Loading on first render, not on import: a chunk that arrives before the page
// hydrates makes Solid discard the server HTML and render the layout again.
const ClientSearch = clientOnly(
	() => import("../search").then((m) => ({ default: m.Search })),
	{ lazy: true }
);

interface NavLinkProps extends ComponentProps<"a"> {
	active?: boolean;
}

function NavLink(props: NavLinkProps) {
	return (
		<a
			class={[
				"relative overflow-hidden border-b-2 px-2 text-slate-900 drop-shadow-[0_35px_35px_rgba(1,1,1,1.75)] transition-all duration-250 dark:text-slate-200",
				{
					"dark:bottom-b-blue-500 border-b-blue-500": props.active,
					"border-transparent": !props.active,
				},
			]}
			{...props}
		>
			{props.children}
		</a>
	);
}

interface MainHeaderProps {}

export function MainHeader(_props: MainHeaderProps) {
	const [isScrolled, setIsScrolled] = createSignal(false);

	const config = useRouteConfig();

	const project = useProject();

	const { setNavOpen } = useOsmiumThemeState();

	onSettled(() => {
		const onScroll = () => {
			setIsScrolled(window.scrollY > 0);
		};
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	});

	return (
		<header
			class={[
				// The background stays the same at every scroll position; only the shadow appears once the page scrolls.
				"bg-bg/80 sticky top-0 z-50 flex items-center justify-between backdrop-blur transition-shadow duration-300",
				{
					"shadow-md shadow-slate-900/5 dark:shadow-none": isScrolled(),
					"shadow-none": !isScrolled(),
				},
			]}
		>
			<div class="max-w-8xl mx-auto grid w-full grid-cols-2 items-center px-4 py-2 lg:grid-cols-[1fr_2fr_1fr]">
				<div class="flex items-center justify-start gap-2">
					<div class="flex lg:hidden">
						<MobileNavigation />
					</div>
					<a
						href={`/${project().projects[project().current].path}`}
						aria-label="Home page"
					>
						<ProjectLogo class="h-9" />
					</a>
				</div>

				<Show
					when={
						Object.keys(project().projects).length > 1 && project().projects
					}
				>
					{(projects) => (
						<ul class="order-2 col-span-2 flex w-full justify-center gap-5 pt-6 lg:col-span-1 lg:w-auto lg:pt-0">
							<For each={Object.entries(projects())}>
								{([p, conf]) => {
									return (
										<li>
											<NavLink
												href={`/${conf.path}${p === "start" ? "/v2" : ""}`}
												onClick={() => setNavOpen(false)}
												active={project()?.current === p}
											>
												{conf.label}
											</NavLink>
										</li>
									);
								}}
							</For>
						</ul>
					)}
				</Show>

				<div class="flex items-center justify-end gap-4 lg:col-start-3">
					<a
						href="/tutorial"
						class="text-sm font-semibold text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-blue-300"
					>
						Tutorial
					</a>
					<ClientSearch />
					<a
						href={`${config().themeConfig?.github}/${project().projects[project().current].path || "solid"}`}
						class="group"
						aria-label="GitHub"
						target="_blank"
						rel="noopener noreferrer"
					>
						<GitHubIcon class="h-6 w-6 fill-slate-800 dark:fill-slate-200 dark:group-hover:fill-slate-300" />
					</a>
					<a
						href={config().themeConfig?.discord}
						class="group"
						aria-label="Discord"
						target="_blank"
						rel="noopener noreferrer"
					>
						<DiscordIcon class="h-6 w-6 fill-slate-800 dark:fill-slate-200 dark:group-hover:fill-slate-300" />
					</a>
					<ThemeSelector />
					<LanguageSelector />
				</div>
			</div>
		</header>
	);
}
